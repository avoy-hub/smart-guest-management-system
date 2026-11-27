export type GuestRole = 'Student' | 'Teacher';
export type AccommodationGender = 'Male' | 'Female';
export type MealType = 'Breakfast' | 'Lunch' | 'Snacks' | 'Dinner';
export type EventType = 'Reporting' | 'Contest' | 'Ceremony';

export interface University {
  uni_id: number;
  uni_name: string;
  short_code: string;
  malePasscode: string;
  femalePasscode: string;
  imageUrl?: string;
  isCustomImage?: boolean;
}

export interface GuestTeam {
  guest_id: number;
  uni_id: number;
  team_name: string;
  coach_name: string;
  contact_no: string;
}

export interface Accommodation {
  acc_id: number;
  uni_id: number;
  guest_id: number | null;
  role: GuestRole;
  gender: AccommodationGender;
  rest_building: string;
  rest_room: string;
  night_building: string;
  night_floor: string;
  night_room: string;
  gate_direction: string;
  volunteer_name: string;
  volunteer_phone: string;
}

export interface Meal {
  meal_id: number;
  meal_type: MealType;
  meal_time: string;
  building_name: string;
  room_or_venue: string;
}

export interface EventSchedule {
  event_id: number;
  event_title: string;
  event_type: EventType;
  start_time: string;
  building_name: string;
  room_no: string;
}

export interface DatabaseState {
  universities: University[];
  guestsTeams: GuestTeam[];
  accommodations: Accommodation[];
  meals: Meal[];
  eventsSchedule: EventSchedule[];
  sequences: {
    uni_id: number;
    guest_id: number;
    acc_id: number;
    meal_id: number;
    event_id: number;
  };
}

export interface GuestLookupResult {
  university: University;
  guest: GuestTeam;
  selectedRole: GuestRole;
  selectedGender: AccommodationGender;
  accommodation: Accommodation | null;
  isTeamOverride: boolean;
  meals: Meal[];
  events: EventSchedule[];
  executedSql: string;
}

export interface DbActionResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}
