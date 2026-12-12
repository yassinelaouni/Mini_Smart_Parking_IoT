export type ParkingSpot = {
  id: string;
  state: "Libre" | "Occupée";
  distance: string;
};

export const PARKING_DATA: ParkingSpot[] = [
  { id: "P01", state: "Libre", distance: "120m" },
  { id: "P02", state: "Occupée", distance: "180m" },
  { id: "P03", state: "Libre", distance: "250m" },
  { id: "P04", state: "Libre", distance: "320m" },
  { id: "P05", state: "Occupée", distance: "400m" },
];
