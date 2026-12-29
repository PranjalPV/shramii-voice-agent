CREATE TABLE IF NOT EXISTS customers(id int primary key, name text, blocked boolean default false);
CREATE TABLE IF NOT EXISTS technicians(id int primary key, name text);
CREATE TABLE IF NOT EXISTS visits(
 day date, id int references customers, tech int references technicians, slot text,
 status text not null, primary key(day,id), unique(day,tech,slot),
 check ((tech is null) = (slot is null)));
CREATE TABLE IF NOT EXISTS waiting(day date,id int references customers, primary key(day,id));
CREATE TABLE IF NOT EXISTS calls(event uuid primary key, day date,id int references customers,
 keypress text, outcome text default 'received', created timestamptz default now());
CREATE OR REPLACE VIEW schedule AS
 SELECT day,t.name technician,slot,c.name customer,status
 FROM visits v JOIN customers c ON v.id=c.id JOIN technicians t ON t.id=v.tech
 WHERE status IN ('confirmed','moved','standby');
INSERT INTO customers(id,name) SELECT i,'Demo '||i FROM generate_series(1,14) i ON CONFLICT DO NOTHING;
INSERT INTO technicians SELECT i,'Tech '||i FROM generate_series(1,3) i ON CONFLICT DO NOTHING;
