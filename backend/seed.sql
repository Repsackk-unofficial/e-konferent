BEGIN;
INSERT INTO facilities(name,address,demo_key) VALUES
('Horizon Academy – DEMO','Nowy Targ (sample location)','horizon'),
('Vertex Business Center – DEMO','Kraków (sample location)','vertex'),
('Alpine Conference Hotel – DEMO','Zakopane (sample location)','alpine')
ON CONFLICT(demo_key) DO NOTHING;
WITH specs(key, n, typ, cap, area, height, floor, amenities) AS (
 VALUES ('horizon','Auditorium A001','Auditorium',220,310,6.2,'Ground floor','Stage, air conditioning, Wi-Fi, step-free access'),
 ('horizon','Laboratory A101','Laboratory',24,72,3.2,'1','Wi-Fi, computer workstations, ventilation'),
 ('horizon','Room A204','Lecture room',48,96,3.5,'2','Wi-Fi, whiteboard, air conditioning'),
 ('horizon','Seminar B102','Seminar room',16,38,2.9,'1','Wi-Fi, daylight'),
 ('vertex','Orion','Meeting room',32,85,3.4,'3','Video conferencing, Wi-Fi, air conditioning'),
 ('vertex','Atlas','Boardroom',12,42,3.1,'4','Video conferencing, blackout blinds'),
 ('vertex','Nova','Training room',40,100,3.6,'2','Wi-Fi, modular tables'),
 ('vertex','Focus','Meeting room',8,24,2.8,'2','Wi-Fi, screen'),
 ('alpine','Tatry','Banquet hall',180,280,5.5,'Ground floor','Stage, backstage, air conditioning'),
 ('alpine','Giewont','Meeting room',80,145,4.2,'Ground floor','Wi-Fi, sound system, step-free access'),
 ('alpine','Morskie Oko','Workshop room',26,65,3.1,'1','Daylight, Wi-Fi'),
 ('alpine','Kasprowy','VIP room',14,45,3.2,'1','Air conditioning, video conferencing')
)
INSERT INTO rooms(facility_id,name,room_type,capacity,area_m2,ceiling_m,floor_label,amenities,description,public)
SELECT f.id,s.n,s.typ,s.cap,s.area,s.height,s.floor,s.amenities,'Illustrative demo space. Specifications are fictional.',true FROM specs s JOIN facilities f ON f.demo_key=s.key ON CONFLICT(facility_id,name) DO NOTHING;
INSERT INTO equipment(room_id,name,inventory_no,mobile,status)
SELECT r.id,e.name,'DEMO-'||r.id||'-'||e.code,e.mobile,'available'
FROM rooms r JOIN facilities f ON f.id=r.facility_id CROSS JOIN (VALUES ('Laser projector','PRJ',false),('Projection screen','SCR',false),('Wireless microphone','MIC',true),('Presentation laptop','LAP',true),('Sound system','AUD',false)) e(name,code,mobile)
WHERE f.demo_key IS NOT NULL ON CONFLICT(inventory_no) DO NOTHING;
INSERT INTO equipment(room_id,name,inventory_no,mobile)
SELECT r.id,'Desktop workstation '||n,'DEMO-'||r.id||'-PC-'||n,false FROM rooms r JOIN facilities f ON f.id=r.facility_id CROSS JOIN generate_series(1,24) n WHERE f.demo_key='horizon' AND r.name='Laboratory A101' ON CONFLICT(inventory_no) DO NOTHING;
INSERT INTO services(facility_id,name,price)
SELECT f.id,s.name,s.price FROM facilities f CROSS JOIN (VALUES ('Coffee break / person',35),('Lunch / person',75),('Backstage / event',250),('Technical support / hour',120),('Room setup',150)) s(name,price) WHERE f.demo_key IS NOT NULL AND NOT EXISTS(SELECT 1 FROM services x WHERE x.facility_id=f.id AND x.name=s.name);
COMMIT;
