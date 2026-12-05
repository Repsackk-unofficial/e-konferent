// V5.7: private media storage and scoped maintenance / audit APIs.
export function registerFacilityManagement({ app, db, route, err, requireScope, scope, manage, room, managementTransaction }) {
    const q = async (sql, values = []) => (await db.query(sql, values)).rows;
    function id(value) {
        const n = Number(value);
        if (!Number.isSafeInteger(n) || n < 1 || n > 2147483647) throw err('Invalid ID');
        return n;
    }
    function image(body) {
        const mime = body.mime;
        if (!['image/jpeg','image/png','image/webp'].includes(mime) || typeof body.data !== 'string' || body.data.length > 2097152 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.data)) throw err('Upload a JPEG, PNG or WebP image up to 1.5 MB.');
        const content = Buffer.from(body.data, 'base64');
        const jpeg = content.length > 4 && content[0] === 255 && content[1] === 216 && content[2] === 255;
        const png = content.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
        const webp = content.length > 12 && content.toString('ascii',0,4) === 'RIFF' && content.toString('ascii',8,12) === 'WEBP';
        if (!content.length || content.length > 1572864 || !({'image/jpeg':jpeg,'image/png':png,'image/webp':webp}[mime])) throw err('Invalid image file');
        return {mime,content};
    }
    async function visibleFacility(r, facilityId) {
        const [f] = await q(`SELECT id FROM facilities WHERE id=$1 AND ($2 OR id=$3 OR EXISTS (SELECT 1 FROM rooms WHERE facility_id=$1 AND public AND enabled))`, [facilityId,r.u.role==='admin',r.u.facility_id]);
        if (!f) throw err('Facility not found',404);
    }
    async function sendImage(res, next, get) {
        try {
            const item = await get();
            if (!item) return res.sendStatus(404);
            res.set('Cache-Control','private, no-store');
            res.type(item.mime).send(item.content);
        } catch(e) { next(e); }
    }
    route('get','/branding', async r => q(`SELECT l.facility_id,l.updated_at FROM facility_logos l JOIN facilities f ON f.id=l.facility_id WHERE $1 OR f.id=$2 OR EXISTS(SELECT 1 FROM rooms WHERE facility_id=f.id AND public AND enabled)`,[r.u.role==='admin',r.u.facility_id]));
    app.get('/api/facilities/:id/logo',(r,res,next)=>sendImage(res,next,async()=>{
        const facilityId=id(r.params.id); await visibleFacility(r,facilityId);
        return (await q('SELECT mime,content FROM facility_logos WHERE facility_id=$1',[facilityId]))[0];
    }));
    route('put','/facilities/:id/logo',async r=>{
        const facilityId=id(r.params.id); requireScope(r.u,facilityId); await visibleFacility(r,facilityId);
        const {mime,content}=image(r.body);
        await q(`INSERT INTO facility_logos(facility_id,mime,content) VALUES($1,$2,$3) ON CONFLICT(facility_id) DO UPDATE SET mime=excluded.mime,content=excluded.content,updated_at=now()`,[facilityId,mime,content]);
        return {ok:true};
    });
    route('delete','/facilities/:id/logo',async r=>{
        const facilityId=id(r.params.id); requireScope(r.u,facilityId);
        await q('DELETE FROM facility_logos WHERE facility_id=$1',[facilityId]); return {ok:true};
    });
    async function visibleRoom(r, roomId) {
        const x=await room(r,roomId);
        if (!x.enabled && r.u.role!=='admin' && r.u.facility_id!==x.facility_id) throw err('Room unavailable',404);
        return x;
    }
    route('get','/rooms/:id/photos',async r=>{
        const roomId=id(r.params.id); await visibleRoom(r,roomId);
        return q('SELECT id,caption,created_at FROM room_photos WHERE room_id=$1 ORDER BY id',[roomId]);
    });
    app.get('/api/rooms/:id/photos/:photoId',(r,res,next)=>sendImage(res,next,async()=>{
        const roomId=id(r.params.id); await visibleRoom(r,roomId);
        return (await q('SELECT mime,content FROM room_photos WHERE room_id=$1 AND id=$2',[roomId,id(r.params.photoId)]))[0];
    }));
    route('post','/rooms/:id/photos',async r=>{
        const roomId=id(r.params.id), x=await visibleRoom(r,roomId); requireScope(r.u,x.facility_id);
        const {mime,content}=image(r.body); const caption=String(r.body.caption||'').trim();
        if(caption.length>160) throw err('Caption is too long');
        return managementTransaction(async client=>{
            await client.query('SELECT id FROM rooms WHERE id=$1 FOR UPDATE',[roomId]);
            const {rows:[count]}=await client.query('SELECT count(*)::int AS n FROM room_photos WHERE room_id=$1',[roomId]);
            if(count.n>=6) throw err('Maximum six photos per room');
            const {rows:[photo]}=await client.query('INSERT INTO room_photos(room_id,mime,content,caption) VALUES($1,$2,$3,$4) RETURNING id,caption,created_at',[roomId,mime,content,caption]);
            return photo;
        });
    });
    route('delete','/rooms/:id/photos/:photoId',async r=>{
        const roomId=id(r.params.id), x=await visibleRoom(r,roomId); requireScope(r.u,x.facility_id);
        await q('DELETE FROM room_photos WHERE room_id=$1 AND id=$2',[roomId,id(r.params.photoId)]); return {ok:true};
    });
    route('post','/equipment/:id/report',async r=>{
        const equipmentId=id(r.params.id);
        const [e]=await q('SELECT e.id,e.name,e.inventory_no,e.room_id,x.name AS room_name,x.facility_id FROM equipment e JOIN rooms x ON x.id=e.room_id WHERE e.id=$1',[equipmentId]);
        if(!e) throw err('Equipment not found',404);
        const x=await visibleRoom(r,e.room_id);
        // External users can report an issue only for a room they currently reserve.
        if(r.u.role!=='admin' && r.u.facility_id!==x.facility_id) {
            const [allowed]=await q(`SELECT id FROM reservations WHERE user_id=$1 AND room_id=$2 AND status IN ('booked','checked_in') AND start_at<=now() AND end_at>now() LIMIT 1`,[r.u.id,x.id]);
            if(!allowed) throw err('An active room booking is required to report equipment in another facility',403);
        }
        const description=String(r.body.description||'').trim(), priority=r.body.priority||'normal';
        if(!description || description.length>2000 || !['low','normal','urgent'].includes(priority)) throw err('Enter a valid issue description and priority');
        return managementTransaction(async client=>{
            await client.query('SELECT id FROM equipment WHERE id=$1 FOR UPDATE',[equipmentId]);
            const {rows:[existing]}=await client.query(`SELECT id FROM maintenance_reports WHERE equipment_id=$1 AND reporter_id=$2 AND status IN ('open','in_progress') LIMIT 1`,[equipmentId,r.u.id]);
            if(existing) throw err('You already have an open report for this device.',409);
            const {rows:[report]}=await client.query(`INSERT INTO maintenance_reports(facility_id,equipment_id,room_name,equipment_name,inventory_no,reporter_id,reporter_name,description,priority) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[e.facility_id,e.id,e.room_name,e.name,e.inventory_no,r.u.id,r.u.name,description,priority]);
            return report;
        });
    });
    route('get','/maintenance',async r=>q(`SELECT m.*,f.name AS facility FROM maintenance_reports m JOIN facilities f ON f.id=m.facility_id WHERE $1 OR ($2 AND m.facility_id=$3) OR m.reporter_id=$4 ORDER BY CASE WHEN status IN ('open','in_progress') THEN 0 ELSE 1 END,created_at DESC LIMIT 300`,[r.u.role==='admin',r.u.role==='manager',r.u.facility_id,r.u.id]));
    route('patch','/maintenance/:id',async r=>{
        if(!manage(r.u)) throw err('Permission denied',403);
        const reportId=id(r.params.id), status=r.body.status, resolution=String(r.body.resolution||'').trim();
        if(!['open','in_progress','resolved','dismissed'].includes(status)||resolution.length>2000) throw err('Invalid report status or note');
        return managementTransaction(async client=>{
            const {rows:[m]}=await client.query('SELECT * FROM maintenance_reports WHERE id=$1 FOR UPDATE',[reportId]);
            if(!m) throw err('Report not found',404); requireScope(r.u,m.facility_id);
            const {rows:[updated]}=await client.query('UPDATE maintenance_reports SET status=$2,resolution=$3,updated_at=now() WHERE id=$1 RETURNING *',[reportId,status,resolution]);
            return updated;
        });
    });
    route('get','/audit',async r=>{
        if(!manage(r.u)) throw err('Permission denied',403);
        return q('SELECT id,actor_name,actor_role,facility_id,action,target,created_at FROM audit_events WHERE $1 OR facility_id=$2 ORDER BY created_at DESC,id DESC LIMIT 300',[r.u.role==='admin',r.u.facility_id]);
    });
}
