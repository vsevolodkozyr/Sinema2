export type Choice = { id: number; name: string };
export type VenueKind = "cinema" | "hall" | "seat";
export type VenueRecord = { id: number; active: boolean; revision: string };
export type Cinema = VenueRecord & {
  name: string;
  location: string;
  address: string;
  timezone: string;
  phone: string;
  email: string;
};
export type Hall = VenueRecord & {
  cinemaId: number;
  name: string;
  description: string;
  screenTypeId: number;
  capacity: number;
};
export type Seat = VenueRecord & { hallId: number; row: string; number: number; seatTypeId: number };
export type HallChoice = Choice & { cinemaId: number; screen: string; screenTypeId: number; active: boolean };
export type LanguageChoice = {
  id: number;
  movieId: number;
  title: string;
  year: number;
  code: string;
  duration: number;
  active: boolean;
};
export type ScheduleChoices = {
  cinemas: Cinema[];
  halls: HallChoice[];
  languages: LanguageChoice[];
};
export type Tariff = { seatTypeId: number; categoryId: number; price: string; fee: string };
export type PriceChange = { seatTypeId: number; categoryId: number; price: string | null; fee: string | null };
export type Screening = {
  id: number;
  hallId: number;
  languageId: number;
  startsAt: string;
  endsAt: string;
  status: "Scheduled" | "Cancelled" | "Completed";
  bookings: number;
  tickets: number;
  future: boolean;
  ended: boolean;
  revision: string;
};
export type PriceEditor = {
  types: Choice[];
  unusedTypes: Choice[];
  categories: Choice[];
  tariffs: Tariff[];
  revision: string;
};
export type ScheduleInput = {
  cinemaId: number;
  movieId: number;
  hallId: number;
  languageId: number;
  localStart: string;
  timezone: string;
  duration: number;
};
export type ListParams = Record<string, string | string[] | undefined>;
