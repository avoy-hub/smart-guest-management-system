export const SCHEMA_DDL_SQL = `-- 1. Universities Entity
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

CREATE INDEX idx_guests_uni ON Guests_Teams (uni_id);
CREATE INDEX idx_acc_lookup ON Accommodation (uni_id, role, gender, guest_id);`;

export const SAMPLE_INSERT_SQL = `-- Insert Universities
INSERT INTO Universities (uni_name, short_code) VALUES
('Bangladesh University of Engineering and Technology', 'BUET'),
('University of Dhaka', 'DU'),
('Chittagong University of Engineering and Technology', 'CUET'),
('Shahjalal University of Science and Technology', 'SUST');

-- Insert Participating Teams (with Coach Name and Contact)
INSERT INTO Guests_Teams (uni_id, team_name, coach_name, contact_no) VALUES
(1, 'BUET_BinaryBuilders', 'Dr. Mahmudul Hasan', '+8801711223301'),
(1, 'BUET_AdaLovelace', 'Dr. Mahmudul Hasan', '+8801711223303'),
(2, 'DU_DhakaDynamos', 'Dr. Tareq Aziz', '+8801812334401'),
(4, 'SUST_SurmaSolvers', 'Dr. Anisur Rahman', '+8801614556601');

-- Insert Role- & Gender-Segregated Accommodation (Student & Teacher, Male & Female)
INSERT INTO Accommodation (
    uni_id, guest_id, role, gender, rest_building, rest_room,
    night_building, night_floor, night_room,
    gate_direction, volunteer_name, volunteer_phone
) VALUES
(1, NULL, 'Student', 'Male', 'Academic Annex (North Male Wing)', 'M-104 (Fresh-Up Lounge)',
 'Shaheed Abdur Rab Hall (Male)', '2nd Floor', '208-B',
 'Enter via Main Gate, walk 150m straight past Central Shaheed Minar.', 'Rakibul Islam', '+8801755010101'),
(1, NULL, 'Student', 'Female', 'Rose Pavilion (South Female Wing)', 'F-102 (Fresh-Up Suite)',
 'Sufia Kamal Hall (Female)', '3rd Floor', '312-A',
 'Enter via Main Gate, take the South Walkway beside Central Library.', 'Nafisa Tabassum', '+8801755010102'),
(1, NULL, 'Teacher', 'Male', 'University Guest House (East Male Wing)', 'GH-M-01',
 'Faculty Quarter Annex (Male Block)', '1st Floor', 'Suite-103',
 'From Main Gate, turn right toward Administration Circle.', 'Tanvir Ahmed', '+8801755010103');

-- Insert Common Meals & Events
INSERT INTO Meals (meal_type, meal_time, building_name, room_or_venue) VALUES
('Breakfast', '07:30 AM – 09:00 AM', 'Central Cafeteria Complex', 'Main Dining Hall (Ground Floor)'),
('Lunch', '01:15 PM – 02:30 PM', 'Multipurpose Banquet Building', 'Grand Banquet Hall (2nd Floor)');

INSERT INTO Events_Schedule (event_title, event_type, start_time, building_name, room_no) VALUES
('Inter-University Programming Contest', 'Contest', '10:30 AM – 03:30 PM', 'IT & Computing Center', 'Labs 301, 302, 303 & 304');`;

export interface VivaQuerySpec {
  id: 'guest_join' | 'building_audit' | 'uni_summary' | 'missing_acc';
  title: string;
  description: string;
  sql: string;
}

export const SAMPLE_JOIN_QUERIES: VivaQuerySpec[] = [
  {
    id: 'guest_join',
    title: 'Team Accommodation & Coach JOIN',
    description:
      'Joins Guests_Teams, Universities, and Accommodation to display each team, its coach, and its segregated Student/Teacher & Male/Female rooms.',
    sql: `SELECT
    u.short_code,
    gt.team_name,
    gt.coach_name,
    a.role,
    a.gender,
    a.rest_building,
    a.rest_room,
    a.night_building,
    a.night_room,
    a.volunteer_name
FROM Guests_Teams gt
INNER JOIN Universities u
    ON gt.uni_id = u.uni_id
INNER JOIN Accommodation a
    ON a.uni_id = gt.uni_id
   AND (a.guest_id = gt.guest_id OR a.guest_id IS NULL)
ORDER BY u.short_code, gt.team_name, a.role, a.gender;`,
  },
  {
    id: 'building_audit',
    title: 'Gender- & Role-Segregated Building Audit',
    description:
      'Verifies strict Male vs. Female building separation and counts all participating teams served by each hall.',
    sql: `SELECT
    a.gender AS wing,
    a.role,
    a.rest_building,
    a.night_building,
    COUNT(DISTINCT gt.guest_id) AS supported_teams,
    STRING_AGG(DISTINCT u.short_code, ', ' ORDER BY u.short_code) AS universities
FROM Accommodation a
JOIN Universities u ON u.uni_id = a.uni_id
LEFT JOIN Guests_Teams gt ON gt.uni_id = a.uni_id
GROUP BY a.gender, a.role, a.rest_building, a.night_building
ORDER BY a.gender, a.role;`,
  },
  {
    id: 'uni_summary',
    title: 'University Team & Coach Summary',
    description:
      'Aggregates total registered teams and distinct faculty coaches per university using LEFT JOIN and COUNT.',
    sql: `SELECT
    u.short_code,
    u.uni_name,
    COUNT(gt.guest_id) AS total_teams,
    COUNT(DISTINCT gt.coach_name) AS total_coaches
FROM Universities u
LEFT JOIN Guests_Teams gt ON gt.uni_id = u.uni_id
GROUP BY u.uni_id, u.short_code, u.uni_name
ORDER BY u.uni_id;`,
  },
  {
    id: 'missing_acc',
    title: 'Missing Student/Teacher or Male/Female Wing Audit',
    description:
      'Cross-joins Student/Teacher and Male/Female cohorts to detect any team missing an accommodation assignment.',
    sql: `SELECT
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
WHERE a.acc_id IS NULL;`,
  },
];

export const COMPLETE_SCHEMA_SQL = `-- University Guest Management System (PostgreSQL Schema)
-- Complete DDL, Sample Data, and Verification Queries

${SCHEMA_DDL_SQL}

${SAMPLE_INSERT_SQL}

-- Sample Verification JOIN Query
${SAMPLE_JOIN_QUERIES[0].sql}
`;
