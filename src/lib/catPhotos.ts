// A real photo for each kind of work, by the category's icon key: an Unsplash photo id, a Pexels photo ("px:123"), or a photo we hold in public/ ("/work/...").
// A category with its own photo (photo_path, set in Admin) uses that instead; one with neither shows its icon.
export const UNS = (id: string, w: number) => id.startsWith("/") ? id
  : id.startsWith("px:") ? `https://images.pexels.com/photos/${id.slice(3)}/pexels-photo-${id.slice(3)}.jpeg?auto=compress&cs=tinysrgb&w=${w}`
  : `https://images.unsplash.com/photo-${id}?w=${w}&q=75&auto=format&fit=crop`;

export const CAT_PHOTO: Record<string, string> = {
  cleaning: "1758273238415-01ec03d9ef27", garden: "1458245201577-fc8a130b8829", moving: "1769972557854-7eae6f95585b",
  delivery: "1665521032636-e8d2f6927053", rubbish: "1670175035057-eec020c03eb9", assembly: "1772338537689-056082f100a9",
  handyman: "1645651964715-d200ce0939cc", maintenance: "1665442348932-6e16d72fe163", pets: "1534361960057-19889db9621e",
  errands: "1588964895597-cfccd6e2dbf9", car: "1605164598708-25701594473e", pool: "1762811054950-b74e0a055c80",
  events: "1555244162-803834f70033", kids: "1560785496-3c9d27877182", tech: "1586024486164-ce9b3d87e09f",
  social: "1611926653458-09294b3142bf", design: "1626785774573-4b799315345d", web: "1498050108023-c5249f4df085",
  writing: "1550592704-6c76defa9985", camera: "1497015289639-54688650d173", admin: "1583521214690-73421a1829a9",
  accounting: "1554224155-6726b3ff858f", fitness: "1775323005381-584af06d83d0", barber: "1503951914875-452162b0f3f1",
  beauty: "1516975080664-ed2fc6a32937", cooking: "1653233797467-1a528819fd4f", bike: "1675798227643-da319f8ee8f7",
  sewing: "1753162660069-d4145d9a95f7",
  labour: "1612945533817-805cc7c32720", promo: "1687293233211-6b0cc3beba70", other: "1663786056091-fcb790594901",
  // Photos we hold for the trades and the kinds of work added in December 2026 (Pexels and Unsplash, free licences).
  aircon: "/work/aircon.jpg", antenna: "/work/antenna.jpg", appliance: "/work/appliance.jpg", art: "/work/art.jpg",
  autoelec: "/work/autoelec.jpg", bakers: "/work/bakers.jpg", blinds: "/work/blinds.jpg", bricks: "/work/bricks.jpg",
  building: "/work/building.jpg", cladding: "/work/cladding.jpg", dance: "/work/dance.jpg", decking: "/work/decking.jpg",
  dents: "/work/dents.jpg", dogtraining: "/work/dogtraining.jpg", driving: "/work/driving.jpg", eldercare: "/work/eldercare.jpg",
  entertainment: "/work/entertainment.jpg", evcharger: "/work/evcharger.jpg", eventav: "/work/eventav.jpg", fencing: "/work/fencing.jpg",
  flooring: "/work/flooring.jpg", florist: "/work/florist.jpg", furniture: "/work/furniture.jpg", garagedoors: "/work/garagedoors.jpg",
  gas: "/work/gas.jpg", glass: "/work/glass.jpg", hospitality: "/work/hospitality.jpg", housesit: "/work/housesit.jpg",
  interior: "/work/interior.jpg", kitchens: "/work/kitchens.jpg", language: "/work/language.jpg", laundry: "/work/laundry.jpg",
  locksmith: "/work/locksmith.jpg", mechanic: "/work/mechanic.jpg", music: "/work/music.jpg", organising: "/work/organising.jpg",
  painting: "/work/painting.jpg", pest: "/work/pest.jpg", plastering: "/work/plastering.jpg", reception: "/work/reception.jpg",
  retail: "/work/retail.jpg", security: "/work/security.jpg", solar: "/work/solar.jpg", sport: "/work/sport.jpg",
  swim: "/work/swim.jpg", tiling: "/work/tiling.jpg", translation: "/work/translation.jpg", transport: "/work/transport.jpg",
  trees: "/work/trees.jpg", tutoring: "/work/tutoring.jpg", tyres: "/work/tyres.jpg", warehouse: "/work/warehouse.jpg",
  waterproofing: "/work/waterproofing.jpg", weddings: "/work/weddings.jpg", windscreen: "/work/windscreen.jpg", xmas: "/work/xmas.jpg",
  electrical: "/tradies/electrical.jpg", plumbing: "/tradies/plumbing.jpg", roofing: "/tradies/roofing.jpg", carpentry: "/tradies/carpentry.jpg",
  concrete: "/tradies/concreting.jpg", landscaping: "/tradies/landscaping.jpg",
  // The 10 kinds of work added on 9 December 2026: a pro doing the job (Pexels, free licence).
  wallpaper: "px:5641766", electronics: "px:6755075", motorbike: "px:9607050", carinspect: "px:6870324", martialarts: "px:7045555",
  sharpening: "px:37258058", balloons: "px:7180208", courier: "px:12725423", drafting: "px:9616961", makeup: "px:35983952",
};

// How the services page groups the kinds of work, so people scan a handful of headings, not one long list.
export const CAT_GROUPS: [string, string[]][] = [
  ["Home and garden", ["cleaning", "garden", "trees", "pool", "maintenance", "handyman", "assembly", "laundry", "organising", "blinds", "furniture", "housesit", "xmas", "sharpening"]],
  ["Trades", ["electrical", "plumbing", "gas", "aircon", "solar", "evcharger", "carpentry", "painting", "plastering", "tiling", "flooring", "fencing", "decking", "concrete", "bricks", "roofing", "cladding", "landscaping", "building", "kitchens", "glass", "garagedoors", "waterproofing", "locksmith", "pest", "appliance", "security", "antenna", "wallpaper", "drafting"]],
  ["Moving and running around", ["moving", "delivery", "rubbish", "errands", "bike", "courier"]],
  ["Cars and vehicles", ["car", "mechanic", "autoelec", "tyres", "windscreen", "dents", "transport", "motorbike", "carinspect"]],
  ["People and pets", ["fitness", "barber", "beauty", "kids", "tutoring", "eldercare", "pets", "dogtraining", "sewing", "makeup"]],
  ["Lessons", ["music", "swim", "driving", "dance", "language", "art", "sport", "martialarts"]],
  ["Food and events", ["cooking", "bakers", "events", "hospitality", "promo", "entertainment", "eventav", "weddings", "florist", "balloons"]],
  ["Business and online", ["labour", "warehouse", "retail", "reception", "social", "design", "web", "camera", "writing", "admin", "accounting", "tech", "translation", "interior", "electronics"]],
];

// A trade's own photo: the tradie photos we hold, otherwise the photo of the kind of work it sits under.
const TRADE_PHOTOS: [RegExp, string][] = [[/electric|solar|ev charger|smoke/i, "electrical"], [/plumb|gas/i, "plumbing"], [/roof|gutter/i, "roofing"], [/carpent|build|deck/i, "carpentry"], [/concret|paving/i, "concreting"], [/landscap|garden|tree|fenc/i, "landscaping"]];
export function tradePhoto(name: string, icon?: string | null) {
  const m = TRADE_PHOTOS.find(([r]) => r.test(name));
  if (m) return `/tradies/${m[1]}.jpg`;
  return icon && CAT_PHOTO[icon] ? UNS(CAT_PHOTO[icon], 300) : null;
}
