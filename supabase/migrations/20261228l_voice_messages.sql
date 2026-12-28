-- Voice messages in Messages (28 Dec): let the chat's file storage take audio as well as photos and videos.
update storage.buckets
   set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime','video/webm','audio/mp4','audio/aac','audio/mpeg','audio/webm','audio/ogg','audio/x-m4a']
 where id = 'job-media';
