E-KONFERENT V5.7 - SMART FACILITY MANAGEMENT
Based on V5.6 frontend and V5.5 backend.

1. Back up your existing application and database.
2. In Supabase SQL Editor run backend/facility-management.sql once. The existing V5.5 notifications.sql migration must already be applied. Both are non-destructive.
3. Copy the backend and frontend files from this archive into the corresponding folders. Preserve .env, CSS, assets, package.json and all remaining files.
4. Commit the five changed/new files, push, and deploy. No new npm dependencies or environment variables are required.
5. Admin/manager: Management -> Facilities -> Logo. Rooms & schedules -> Photos. Existing photos are used as room cover and gallery. Add a room before uploading photos. Maximum six photos per room, JPEG/PNG/WebP, 1.5 MiB per file. Images stored in PostgreSQL; monitor database quota.
6. Equipment or room details -> Report issue. Maintenance -> update status and resolution. External customers and users reporting outside their facility need a current active room reservation. Reports do not automatically change equipment status. Notifications are checked every 30 seconds in the browser; no email/push.
7. Activity log: last 300 recorded successful business API mutations, starting with this deployment. Admin sees global activity; managers see activity associated with their own user facility. Global administrator events normally appear only in the global log. Audit writes are best effort after HTTP success, not a tamper-proof compliance log. No passwords, tokens or request bodies are recorded.
8. Existing Google Calendar features are retained but no Google Cloud configuration is required.

Validation: Node syntax checks performed for all changed JavaScript. Live PostgreSQL migration, browser UI, OAuth and end-to-end permissions have not been tested. Test on a separate database before selling.
