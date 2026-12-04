BEGIN;
INSERT INTO facilities(name,address,demo_key) VALUES
('Akademia Horizon – DEMO','Nowy Targ (lokalizacja przykładowa)','horizon'),
('Vertex Business Center – DEMO','Kraków (lokalizacja przykładowa)','vertex'),
('Alpine Conference Hotel – DEMO','Zakopane (lokalizacja przykładowa)','alpine')
ON CONFLICT(demo_key) DO NOTHING;
WITH specs(key, n, typ, cap, area, height, floor, amenities) AS (
 VALUES ('horizon','Aula A001','Aula',220,310,6.2,'Parter','Scena, klimatyzacja, Wi-Fi, dostęp bez barier'),
 ('horizon','Laboratorium A101','Laboratorium',24,72,3.2,'1','Wi-Fi, stanowiska komputerowe, wentylacja'),
 ('horizon','Sala A204','Sala wykładowa',48,96,3.5,'2','Wi-Fi, tablica, klimatyzacja'),
 ('horizon','Seminarium B102','Sala seminaryjna',16,38,2.9,'1','Wi-Fi, światło dzienne'),
 ('vertex','Orion','Sala konferencyjna',32,85,3.4,'3','Wideokonferencje, Wi-Fi, klimatyzacja'),
 ('vertex','Atlas','Sala zarządu',12,42,3.1,'4','Wideokonferencje, zaciemnienie'),
 ('vertex','Nova','Sala szkoleniowa',40,100,3.6,'2','Wi-Fi, stoły modułowe'),
 ('vertex','Focus','Sala spotkań',8,24,2.8,'2','Wi-Fi, ekran'),
 ('alpine','Tatry','Sala bankietowa',180,280,5.5,'Parter','Scena, backstage, klimatyzacja'),
 ('alpine','Giewont','Sala konferencyjna',80,145,4.2,'Parter','Wi-Fi, nagłośnienie, dostęp bez barier'),
 ('alpine','Morskie Oko','Sala warsztatowa',26,65,3.1,'1','Światło dzienne, Wi-Fi'),
 ('alpine','Kasprowy','Sala VIP',14,45,3.2,'1','Klimatyzacja, wideokonferencje')
)
INSERT INTO rooms(facility_id,name,room_type,capacity,area_m2,ceiling_m,floor_label,amenities,description,public)
SELECT f.id,s.n,s.typ,s.cap,s.area,s.height,s.floor,s.amenities,'Przykładowa przestrzeń demonstracyjna. Parametry fikcyjne.',true FROM specs s JOIN facilities f ON f.demo_key=s.key ON CONFLICT(facility_id,name) DO NOTHING;
INSERT INTO equipment(room_id,name,inventory_no,mobile,status)
SELECT r.id,e.name,'DEMO-'||r.id||'-'||e.code,e.mobile,'available'
FROM rooms r JOIN facilities f ON f.id=r.facility_id CROSS JOIN (VALUES ('Projektor laserowy','PRJ',false),('Ekran projekcyjny','SCR',false),('Mikrofon bezprzewodowy','MIC',true),('Laptop prezentacyjny','LAP',true),('System nagłośnienia','AUD',false)) e(name,code,mobile)
WHERE f.demo_key IS NOT NULL ON CONFLICT(inventory_no) DO NOTHING;
INSERT INTO equipment(room_id,name,inventory_no,mobile)
SELECT r.id,'Komputer stanowiskowy '||n,'DEMO-'||r.id||'-PC-'||n,false FROM rooms r JOIN facilities f ON f.id=r.facility_id CROSS JOIN generate_series(1,24) n WHERE f.demo_key='horizon' AND r.name='Laboratorium A101' ON CONFLICT(inventory_no) DO NOTHING;
INSERT INTO services(facility_id,name,price)
SELECT f.id,s.name,s.price FROM facilities f CROSS JOIN (VALUES ('Przerwa kawowa / osoba',35),('Lunch / osoba',75),('Backstage / wydarzenie',250),('Obsługa techniczna / godzina',120),('Przygotowanie sali',150)) s(name,price) WHERE f.demo_key IS NOT NULL AND NOT EXISTS(SELECT 1 FROM services x WHERE x.facility_id=f.id AND x.name=s.name);
COMMIT;
