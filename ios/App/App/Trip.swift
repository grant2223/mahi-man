import Foundation
import CoreLocation
import UIKit
import Capacitor

/* The worker's trip to a job, sent by the phone itself so it keeps going when Mahi Man is swiped closed.
   While the app is open or in the background: an update every few seconds. Once it's closed, iOS wakes it again
   on each significant move (about every 500 m), and it sends from there, until the server says the trip is over.
   The key only works for this one trip. */
final class TripTracker: NSObject, CLLocationManagerDelegate {
    static let shared = TripTracker()
    private let manager = CLLocationManager()
    private var lastSent = Date.distantPast
    private let d = UserDefaults.standard

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.distanceFilter = 15
        manager.pausesLocationUpdatesAutomatically = false
        manager.activityType = .automotiveNavigation
    }

    var on: Bool { d.string(forKey: "mm-trip-key") != nil }

    func start(key: String, url: String, apikey: String) {
        d.set(key, forKey: "mm-trip-key"); d.set(url, forKey: "mm-trip-url"); d.set(apikey, forKey: "mm-trip-apikey")
        lastSent = .distantPast
        run()
    }

    // Called on every launch: picks the trip back up when iOS relaunches the app for a location update.
    func resume() { if on { run() } }

    private func run() {
        manager.allowsBackgroundLocationUpdates = true
        manager.showsBackgroundLocationIndicator = true
        // "Always" lets iOS wake Mahi Man after it's been closed; with "While using" it still works until then.
        if manager.authorizationStatus == .authorizedWhenInUse || manager.authorizationStatus == .notDetermined { manager.requestAlwaysAuthorization() }
        manager.startUpdatingLocation()
        manager.startMonitoringSignificantLocationChanges()
    }

    func stop() {
        manager.stopUpdatingLocation()
        manager.stopMonitoringSignificantLocationChanges()
        manager.allowsBackgroundLocationUpdates = false
        for k in ["mm-trip-key", "mm-trip-url", "mm-trip-apikey"] { d.removeObject(forKey: k) }
    }

    func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last, Date().timeIntervalSince(lastSent) >= 5 else { return }
        lastSent = Date()
        send(l)
    }

    func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {}

    private func send(_ l: CLLocation) {
        guard let key = d.string(forKey: "mm-trip-key"), let base = d.string(forKey: "mm-trip-url"), let apikey = d.string(forKey: "mm-trip-apikey"),
              let url = URL(string: base + "/rest/v1/rpc/share_location_key") else { return }
        var req = URLRequest(url: url, timeoutInterval: 10)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(apikey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer " + apikey, forHTTPHeaderField: "Authorization")
        let body: [String: Any] = ["p_key": key, "p_lat": l.coordinate.latitude, "p_lng": l.coordinate.longitude,
                                   "p_heading": l.course >= 0 ? l.course : NSNull(), "p_accuracy": l.horizontalAccuracy >= 0 ? l.horizontalAccuracy : NSNull()]
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        // Finish sending even if iOS is about to put the app back to sleep.
        var task: UIBackgroundTaskIdentifier = .invalid
        task = UIApplication.shared.beginBackgroundTask { UIApplication.shared.endBackgroundTask(task); task = .invalid }
        URLSession.shared.dataTask(with: req) { [weak self] data, res, _ in
            defer { if task != .invalid { UIApplication.shared.endBackgroundTask(task) } }
            guard let code = (res as? HTTPURLResponse)?.statusCode, code < 400, let data = data else { return } // no signal: next update tries again
            if String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) == "false" {
                DispatchQueue.main.async { self?.stop() } // arrived, cancelled or reassigned
            }
        }.resume()
    }
}

@objc(TripPlugin)
public class TripPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TripPlugin"
    public let jsName = "Trip"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "running", returnType: CAPPluginReturnPromise),
    ]

    @objc func start(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let url = call.getString("url"), let apikey = call.getString("apikey") else { call.reject("Missing trip details"); return }
        DispatchQueue.main.async { TripTracker.shared.start(key: key, url: url, apikey: apikey); call.resolve() }
    }

    @objc func stop(_ call: CAPPluginCall) { DispatchQueue.main.async { TripTracker.shared.stop(); call.resolve() } }

    @objc func running(_ call: CAPPluginCall) { call.resolve(["on": TripTracker.shared.on]) }
}

// The app's web view, with Mahi Man's own native pieces added.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TripPlugin())
    }
}
