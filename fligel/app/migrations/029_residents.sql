CREATE TABLE residents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  payload bytea NOT NULL,
  version int NOT NULL DEFAULT 1
);
CREATE INDEX residents_booking ON residents(booking_id);
