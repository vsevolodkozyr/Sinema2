export type SeatState = "Available" | "Reserved" | "Sold" | "Inactive" | "Unpriced";
export interface Seat {
  id: number;
  row: string;
  number: number;
  type: string;
  typeId: number;
  state: SeatState;
}

export interface TicketPrice { price: string; fee: string }
export interface Offer extends TicketPrice { typeId: number; categoryId: number; category: string }

export interface SeatMap {
  slotRevision: string;
  showtimeId: number;
  movieId: number;
  title: string;
  cinema: string;
  hall: string;
  screen: string;
  language: string;
  startsAt: string;
  timezone: string;
  open: boolean;
  status: "Scheduled" | "Cancelled" | "Completed";
  seats: Seat[];
  offers: Offer[];
}

export interface Selection extends TicketPrice, Pick<Seat, "row" | "number" | "typeId"> {
  seatId: number;
  categoryId: number;
}
export interface ReservationInput {
  slotRevision: string;
  showtimeId: number;
  movieId: number;
  afterBookingId: number;
  contactEmail: string;
  selections: Selection[];
}

export interface BookedTicket extends TicketPrice {
  id: number;
  row: string;
  number: number;
  type: string;
  category: string;
  status: "Reserved" | "Active" | "Used" | "Cancelled";
  code: string | null;
  issuedAt: string | null;
}

export interface Reservation {
  id: number;
  showtimeId: number;
  movieId: number;
  title: string;
  cinema: string;
  hall: string;
  startsAt: string;
  timezone: string;
  contactEmail: string;
  status: "Pending" | "Paid" | "Expired" | "Cancelled";
  createdAt: string;
  deadline: string;
  serverNow: string;
  tickets: BookedTicket[];
}

export interface CheckoutRecovery {
  latestId: number;
  booking: Pick<Reservation, "id" | "status"> | null;
}

export type Confirmation = { state: "preview"; text: string } | { state: "accepted" | "failed" };

