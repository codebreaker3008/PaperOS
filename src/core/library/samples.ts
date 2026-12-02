/**
 * SAMPLE DATA — fictional, created for PaperOS demonstrations. Not real people or companies.
 * The same files are published under public/samples/ for download.
 */

export const SAMPLE_EXPENSES_CSV = `date,category,description,amount
2026-11-01,Rent,November rent,850
2026-11-02,Groceries,Weekly shop,64.20
2026-11-03,Transport,Bus pass,45
2026-11-04,Utilities,Electricity,72.35
2026-11-05,Dining,Lunch with team,18.50
2026-11-07,Groceries,Market,23.80
2026-11-08,Entertainment,Cinema,12
2026-11-09,Groceries,Weekly shop,58.90
2026-11-10,Utilities,Internet,39.99
2026-11-11,Dining,Dinner,41.25
2026-11-12,Health,Pharmacy,16.40
2026-11-14,Transport,Taxi,22.10
2026-11-15,Groceries,Weekly shop,61.75
2026-11-16,Entertainment,Concert,55
2026-11-17,Dining,Coffee,4.80
2026-11-18,Shopping,Winter coat,120
2026-11-19,Groceries,Bakery,9.60
2026-11-20,Health,Gym membership,30
2026-11-21,Dining,Takeaway,27.30
2026-11-22,Groceries,Weekly shop,66.15
2026-11-23,Transport,Train ticket,38
2026-11-24,Utilities,Water,21.50
2026-11-25,Shopping,Books,34.99
2026-11-26,Dining,Birthday dinner,63.40
2026-11-27,Groceries,Market,19.25
2026-11-28,Entertainment,Streaming,11.99
2026-11-29,Groceries,Weekly shop,59.40
2026-11-30,Misc,Unreadable receipt,
2026-11-30,Misc,Refund (negative),-15
`;

export const SAMPLE_CONTACTS_CSV = `name,email,region,signup,spend
Ada Byron,ada@example.com,North,2026-01-14,420
Charles Babbage,charles@example.com,South,2026-02-03,310
Grace Hopper,grace@example.com,,2026-02-21,515
Ada Byron, ADA@example.com ,North,2026-01-14,420
Alan Turing,alan@example.com,East,2026-03-09,280
Katherine Johnson,katherine@example.com,West,2026-03-30,610
Herman Hollerith,herman@example,North,2026-04-02,150
Joan Clarke,joan@example.com,,2026-04-18,
Grace Hopper,grace@example.com,North,2026-02-21,515
John von Neumann,,South,2026-05-01,90
Margaret Hamilton,margaret@example.com,East,2026-05-12,705
Dennis Ritchie,dennis@example.com,West,2026-06-07,330
Barbara Liskov,barbara@example.com,North,2026-06-20,455
Edsger Dijkstra,edsger@example.com,,2026-07-02,265
Frances Allen,frances@example.com,South,2026-07-19,390
Margaret Hamilton,margaret@example.com,East,2026-05-12,705
`;

export const SAMPLE_INVENTORY_CSV = `item,onHand,reorderLevel,unitCost
Punch cards (box),12,20,8.50
Ink ribbon,4,10,3.25
A4 paper (ream),40,25,4.10
Card sleeves,8,30,0.40
Stapler,6,4,7.90
Toner cartridge,2,5,48.00
Index tabs,15,40,0.15
Envelopes (100),9,12,5.60
Clipboard,11,6,2.75
Label tape,3,8,9.20
`;

export interface SampleDataset {
  source: string;
  title: string;
  description: string;
  csv: string;
}

export const SAMPLE_DATASETS: SampleDataset[] = [
  { source: 'expenses.csv', title: 'Sample expenses (fictional)', description: 'One month of household expenses with one empty and one negative amount.', csv: SAMPLE_EXPENSES_CSV },
  { source: 'contacts.csv', title: 'Sample contacts (fictional)', description: 'Contact list with duplicates, bad emails and missing regions.', csv: SAMPLE_CONTACTS_CSV },
  { source: 'inventory.csv', title: 'Sample inventory (fictional)', description: 'Office supplies with stock levels and reorder thresholds.', csv: SAMPLE_INVENTORY_CSV },
];
