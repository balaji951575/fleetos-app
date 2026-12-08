export type Company = { id: string; display_name: string; legal_name: string }
export type Customer = { id: string; name: string }
export type Vehicle = { id: string; vehicle_number: string }
export type Trip = {
  id: string
  trip_date: string
  customer_id?: string | null
  route_description: string
  number_of_trips: number
  rate_per_trip: number
  additional_charges: number
  deductions: number
  total_amount: number | null
  status: string
  customers?: { name: string } | null
}
