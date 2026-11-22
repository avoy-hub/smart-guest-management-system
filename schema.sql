-- ============================================================================
-- University Guest Management System (DBMS Course Project)
-- Target RDBMS: PostgreSQL 15+
-- Constraints:
--   1. Guests_Teams stores each participating team once with uni_id,
--      plain team_name, coach_name, and contact_no (no separate coach rows,
--      and no team-gender labels).
--   2. Accommodation is strictly segregated by role ('Student' vs. 'Teacher')
--      and gender ('Male' vs. 'Female') across separate Rest & Night Stay
--      buildings/rooms.
--   3. Accommodation supports university-wide rules (guest_id IS NULL) and
--      optional team-specific overrides (guest_id REFERENCES Guests_Teams).
--   4. Meals and Events_Schedule follow a common campus schedule and venue.
-- ============================================================================

DROP TABLE IF EXISTS Events_Schedule CASCADE;
DROP TABLE IF EXISTS Meals CASCADE;
DROP TABLE IF EXISTS Accommodation CASCADE;
DROP TABLE IF EXISTS Guests_Teams CASCADE;
DROP TABLE IF EXISTS Universities CASCADE;

-- 1. Universities Entity
CREATE TABLE Universities (
    uni_id      SERIAL PRIMARY KEY,
    uni_name    VARCHAR(150) NOT NULL UNIQUE,
    short_code  VARCHAR(20)  NOT NULL UNIQUE
);

-- 2. Guests_Teams Entity (1:N with Universities; one row per team + coach)
CREATE TABLE Guests_Teams (
    guest_id    SERIAL PRIMARY KEY,
    uni_id      INTEGER      NOT NULL REFERENCES Universities(uni_id) ON DELETE RESTRICT,
    team_name   VARCHAR(120) NOT NULL,
    coach_name  VARCHAR(120) NOT NULL,
    contact_no  VARCHAR(30)  NOT NULL,
    CONSTRAINT uq_team_per_uni UNIQUE (uni_id, team_name)
);

-- 3. Accommodation Entity (Strictly Role & Gender Segregated Rest + Night Stay)
CREATE TABLE Accommodation (
    acc_id          SERIAL PRIMARY KEY,
    uni_id          INTEGER      NOT NULL REFERENCES Universities(uni_id) ON DELETE RESTRICT,
    guest_id        INTEGER      NULL REFERENCES Guests_Teams(guest_id) ON DELETE CASCADE,
    role            VARCHAR(20)  NOT NULL CHECK (role IN ('Student', 'Teacher')),
    gender          VARCHAR(10)  NOT NULL CHECK (gender IN ('Male', 'Female')),
    rest_building   VARCHAR(120) NOT NULL,
    rest_room       VARCHAR(40)  NOT NULL,
    night_building  VARCHAR(120) NOT NULL,
    night_floor     VARCHAR(40)  NOT NULL,
    night_room      VARCHAR(40)  NOT NULL,
    gate_direction  TEXT         NOT NULL,
    volunteer_name  VARCHAR(100) NOT NULL,
    volunteer_phone VARCHAR(30)  NOT NULL
);

-- Partial Unique Indexes for University-wide defaults and Team-specific overrides
CREATE UNIQUE INDEX uq_acc_uni_cohort
    ON Accommodation (uni_id, role, gender)
    WHERE guest_id IS NULL;

CREATE UNIQUE INDEX uq_acc_team_role_gender
    ON Accommodation (guest_id, role, gender)
    WHERE guest_id IS NOT NULL;

-- 4. Meals Entity (Common Schedule & Venue)
CREATE TABLE Meals (
    meal_id       SERIAL PRIMARY KEY,
    meal_type     VARCHAR(20)  NOT NULL CHECK (meal_type IN ('Breakfast', 'Lunch', 'Snacks', 'Dinner')),
    meal_time     VARCHAR(60)  NOT NULL,
    building_name VARCHAR(120) NOT NULL,
    room_or_venue VARCHAR(120) NOT NULL
);

-- 5. Events_Schedule Entity (Common Schedule & Venue)
CREATE TABLE Events_Schedule (
    event_id      SERIAL PRIMARY KEY,
    event_title   VARCHAR(160) NOT NULL,
    event_type    VARCHAR(20)  NOT NULL CHECK (event_type IN ('Reporting', 'Contest', 'Ceremony')),
    start_time    VARCHAR(60)  NOT NULL,
    building_name VARCHAR(120) NOT NULL,
    room_no       VARCHAR(80)  NOT NULL
);

-- Lookup Indexes
CREATE INDEX idx_guests_uni ON Guests_Teams (uni_id);
CREATE INDEX idx_acc_lookup ON Accommodation (uni_id, role, gender, guest_id);

-- ============================================================================
-- Seed Data: 4 Participating Universities & Plain Team Records with Coaches
-- ============================================================================

INSERT INTO Universities (uni_name, short_code) VALUES
('Bangladesh University of Engineering and Technology', 'BUET'),
('University of Dhaka', 'DU'),
('Chittagong University of Engineering and Technology', 'CUET'),
('Shahjalal University of Science and Technology', 'SUST');

-- Guests_Teams (Plain team names with assigned coach_name and contact_no)
INSERT INTO Guests_Teams (uni_id, team_name, coach_name, contact_no) VALUES
(1, 'BUET_BinaryBuilders', 'Dr. Mahmudul Hasan', '+8801711223301'),
(1, 'BUET_ApexCoders', 'Prof. Farhana Yasmin', '+8801711223302'),
(1, 'BUET_AdaLovelace', 'Dr. Mahmudul Hasan', '+8801711223303'),

(2, 'DU_DhakaDynamos', 'Dr. Tareq Aziz', '+8801812334401'),
(2, 'DU_CurieCircuit', 'Dr. Nusrat Jahan', '+8801812334402'),
(2, 'DU_OmegaCoders', 'Dr. Tareq Aziz', '+8801812334403'),

(3, 'CUET_KarnaphuliBytes', 'Prof. Kamal Uddin', '+8801913445501'),
(3, 'CUET_HilltopCoders', 'Ms. Sadia Rahman', '+8801913445502'),

(4, 'SUST_SurmaSolvers', 'Dr. Anisur Rahman', '+8801614556601'),
(4, 'SUST_MonipuriLogic', 'Dr. Tasnim Chowdhury', '+8801614556602');

-- Accommodations (Strictly Male vs Female buildings, Student vs Teacher rooms)
INSERT INTO Accommodation (
    uni_id, guest_id, role, gender,
    rest_building, rest_room,
    night_building, night_floor, night_room,
    gate_direction, volunteer_name, volunteer_phone
) VALUES
-- BUET
(1, NULL, 'Student', 'Male',
 'Academic Annex (North Male Wing)', 'M-104 (Fresh-Up Lounge)',
 'Shaheed Abdur Rab Hall (Male)', '2nd Floor', '208-B',
 'Enter via Main Gate, walk 150m straight past the Central Shaheed Minar, turn left toward the North Residential Zone.',
 'Rakibul Islam', '+8801755010101'),
(1, NULL, 'Student', 'Female',
 'Rose Pavilion (South Female Wing)', 'F-102 (Fresh-Up Suite)',
 'Sufia Kamal Hall (Female)', '3rd Floor', '312-A',
 'Enter via Main Gate, take the shaded South Walkway beside the Central Library for 120m to the gated Female Hall entrance.',
 'Nafisa Tabassum', '+8801755010102'),
(1, NULL, 'Teacher', 'Male',
 'University Guest House (East Male Wing)', 'GH-M-01',
 'Faculty Quarter Annex (Male Block)', '1st Floor', 'Suite-103',
 'From Main Gate, turn right toward the Administration Circle; the Guest House is directly opposite the Registrar Building.',
 'Tanvir Ahmed', '+8801755010103'),
(1, NULL, 'Teacher', 'Female',
 'University Guest House (West Female Wing)', 'GH-F-01',
 'Faculty Quarter Annex (Female Block)', '1st Floor', 'Suite-108',
 'From Main Gate, take the shuttle lane to the West Faculty Courtyard beside the Botanical Garden.',
 'Maliha Chowdhury', '+8801755010104'),

-- DU
(2, NULL, 'Student', 'Male',
 'Academic Annex (North Male Wing)', 'M-106 (Fresh-Up Lounge)',
 'Dr. M. A. Rashid Hall (Male)', '1st Floor', '114-A',
 'Enter via Main Gate, proceed straight 200m past the Fountain Plaza, and take the North-East Hall Road.',
 'Mehedi Hasan', '+8801855020201'),
(2, NULL, 'Student', 'Female',
 'Rose Pavilion (South Female Wing)', 'F-105 (Fresh-Up Suite)',
 'Taposhi Rabeya Hall (Female)', '2nd Floor', '219-B',
 'Enter via Main Gate, walk 140m South along the Central Auditorium Arcade to reach Taposhi Rabeya Hall Gate.',
 'Sumaiya Akter', '+8801855020202'),
(2, NULL, 'Teacher', 'Male',
 'University Guest House (East Male Wing)', 'GH-M-02',
 'Faculty Quarter Annex (Male Block)', '2nd Floor', 'Suite-201',
 'From Main Gate, turn right toward the Administration Circle; take the East elevator to 2nd Floor.',
 'Tanvir Ahmed', '+8801755010103'),
(2, NULL, 'Teacher', 'Female',
 'University Guest House (West Female Wing)', 'GH-F-02',
 'Faculty Quarter Annex (Female Block)', '2nd Floor', 'Suite-206',
 'From Main Gate, follow the West Faculty Courtyard path to the South-West Guest Reception desk.',
 'Maliha Chowdhury', '+8801755010104'),

-- CUET
(3, NULL, 'Student', 'Male',
 'Academic Annex (North Male Wing)', 'M-108 (Fresh-Up Lounge)',
 'Shaheed Abdur Rab Hall (Male)', '3rd Floor', '305-A',
 'Enter via Main Gate, walk 150m straight past the Central Shaheed Minar, turn left toward the North Residential Zone.',
 'Sabbir Hossain', '+8801955030301'),
(3, NULL, 'Student', 'Female',
 'Rose Pavilion (South Female Wing)', 'F-108 (Fresh-Up Suite)',
 'Sufia Kamal Hall (Female)', '4th Floor', '404-B',
 'Enter via Main Gate, take the South Walkway past the Central Library to the Female Hall Security Desk.',
 'Jannatul Ferdous', '+8801955030302'),
(3, NULL, 'Teacher', 'Male',
 'University Guest House (East Male Wing)', 'GH-M-03',
 'Faculty Quarter Annex (Male Block)', '2nd Floor', 'Suite-204',
 'From Main Gate, turn right toward Administration Circle; East Guest Wing is 80m ahead.',
 'Ashraful Alam', '+8801955030303'),
(3, NULL, 'Teacher', 'Female',
 'University Guest House (West Female Wing)', 'GH-F-03',
 'Faculty Quarter Annex (Female Block)', '2nd Floor', 'Suite-209',
 'From Main Gate, take the West Faculty Courtyard path beside the Botanical Garden.',
 'Farzana Karim', '+8801955030304'),

-- SUST
(4, NULL, 'Student', 'Male',
 'Academic Annex (North Male Wing)', 'M-110 (Fresh-Up Lounge)',
 'Dr. M. A. Rashid Hall (Male)', '2nd Floor', '221-C',
 'Enter via Main Gate, walk straight 200m past Fountain Plaza onto the North-East Hall Road.',
 'Imran Mahmud', '+8801655040401'),
(4, NULL, 'Student', 'Female',
 'Rose Pavilion (South Female Wing)', 'F-110 (Fresh-Up Suite)',
 'Taposhi Rabeya Hall (Female)', '3rd Floor', '310-A',
 'Enter via Main Gate, follow the South Arcade past Central Auditorium to Taposhi Rabeya Hall.',
 'Raisa Siddiqui', '+8801655040402'),
(4, NULL, 'Teacher', 'Male',
 'University Guest House (East Male Wing)', 'GH-M-04',
 'Faculty Quarter Annex (Male Block)', '3rd Floor', 'Suite-302',
 'From Main Gate, turn right toward Administration Circle and proceed to East Guest House Reception.',
 'Ashraful Alam', '+8801955030303'),
(4, NULL, 'Teacher', 'Female',
 'University Guest House (West Female Wing)', 'GH-F-04',
 'Faculty Quarter Annex (Female Block)', '3rd Floor', 'Suite-305',
 'From Main Gate, follow the West Faculty Courtyard path to West Guest House Reception.',
 'Farzana Karim', '+8801955030304');

-- Common Meals (Shared across all universities, roles, and genders)
INSERT INTO Meals (meal_type, meal_time, building_name, room_or_venue) VALUES
('Breakfast', '07:30 AM – 09:00 AM', 'Central Cafeteria Complex', 'Main Dining Hall (Ground Floor)'),
('Lunch',     '01:15 PM – 02:30 PM', 'Multipurpose Banquet Building', 'Grand Banquet Hall (2nd Floor)'),
('Snacks',    '05:00 PM – 05:45 PM', 'CSE Academic Building', 'Atrium Refreshment Zone'),
('Dinner',    '08:00 PM – 09:30 PM', 'Multipurpose Banquet Building', 'Grand Banquet Hall (2nd Floor)');

-- Common Events Schedule (Shared across all guests)
INSERT INTO Events_Schedule (event_title, event_type, start_time, building_name, room_no) VALUES
('Team Kit Collection & Registration Desk', 'Reporting', '08:00 AM – 09:15 AM', 'CSE Academic Building', 'Ground Lobby & Room 101'),
('Opening Briefing & System Check (Mock)',   'Reporting', '09:30 AM – 10:15 AM', 'Central Auditorium', 'Main Hall'),
('Inter-University Programming Contest',     'Contest',   '10:30 AM – 03:30 PM', 'IT & Computing Center', 'Labs 301, 302, 303 & 304'),
('DBMS Project Showcase & Presentation',        'Contest',   '04:00 PM – 05:30 PM', 'CSE Academic Building', 'Seminar Room 402'),
('Prize Giving & Closing Ceremony',          'Ceremony',  '06:00 PM – 07:45 PM', 'Central Auditorium', 'Main Hall & VIP Gallery');

-- ============================================================================
-- Sample JOIN Queries for Team/Coach Lookup & DBMS Verification
-- ============================================================================

-- Query 1: Guest Lookup Multi-Table JOIN (Team + Selected Role + Gender Wing)
SELECT
    u.short_code,
    u.uni_name,
    gt.team_name,
    gt.coach_name,
    gt.contact_no,
    a.role,
    a.gender,
    a.rest_building,
    a.rest_room,
    a.night_building,
    a.night_floor,
    a.night_room,
    a.gate_direction,
    a.volunteer_name,
    a.volunteer_phone
FROM Guests_Teams gt
INNER JOIN Universities u
    ON gt.uni_id = u.uni_id
INNER JOIN Accommodation a
    ON a.uni_id = gt.uni_id
   AND (a.guest_id = gt.guest_id OR a.guest_id IS NULL)
WHERE gt.guest_id = 1
  AND a.role      = 'Student'
  AND a.gender    = 'Female'
ORDER BY (a.guest_id IS NULL) ASC
LIMIT 1;

-- Query 2: Gender- & Role-Segregated Building Audit
SELECT
    a.gender,
    a.role,
    a.rest_building,
    a.night_building,
    COUNT(DISTINCT gt.guest_id) AS supported_teams,
    STRING_AGG(DISTINCT u.short_code, ', ' ORDER BY u.short_code) AS universities
FROM Accommodation a
JOIN Universities u ON u.uni_id = a.uni_id
LEFT JOIN Guests_Teams gt ON gt.uni_id = a.uni_id
GROUP BY a.gender, a.role, a.rest_building, a.night_building
ORDER BY a.gender, a.role;

-- Query 3: University Team & Coach Summary
SELECT
    u.uni_id,
    u.short_code,
    u.uni_name,
    COUNT(gt.guest_id) AS total_teams,
    COUNT(DISTINCT gt.coach_name) AS total_coaches
FROM Universities u
LEFT JOIN Guests_Teams gt ON gt.uni_id = u.uni_id
GROUP BY u.uni_id, u.short_code, u.uni_name
ORDER BY u.uni_id;

-- Query 4: Audit Teams Missing Any (Role, Gender) Accommodation Coverage
SELECT
    u.short_code,
    gt.team_name,
    r.role,
    g.gender
FROM Guests_Teams gt
JOIN Universities u ON u.uni_id = gt.uni_id
CROSS JOIN (VALUES ('Student'), ('Teacher')) AS r(role)
CROSS JOIN (VALUES ('Male'), ('Female')) AS g(gender)
LEFT JOIN Accommodation a
    ON a.uni_id = gt.uni_id
   AND a.role   = r.role
   AND a.gender = g.gender
   AND (a.guest_id = gt.guest_id OR a.guest_id IS NULL)
WHERE a.acc_id IS NULL;
