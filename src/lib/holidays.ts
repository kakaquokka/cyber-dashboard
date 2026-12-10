export interface Holiday {
  date: string;
  name: string;
}

// Official gazetted general holidays (source: GovHK).
// Add a new year here when the government gazettes it.
const OFFICIAL_HOLIDAYS: Record<number, Holiday[]> = {
  2027: [
    { date: '2027-01-01', name: "The first day of January" },
    { date: '2027-02-06', name: "Lunar New Year's Day" },
    { date: '2027-02-08', name: 'The third day of Lunar New Year' },
    { date: '2027-02-09', name: 'The fourth day of Lunar New Year' },
    { date: '2027-03-26', name: 'Good Friday' },
    { date: '2027-03-27', name: 'The day following Good Friday' },
    { date: '2027-03-29', name: 'Easter Monday' },
    { date: '2027-04-05', name: 'Ching Ming Festival' },
    { date: '2027-05-01', name: 'Labour Day' },
    { date: '2027-05-13', name: "The Buddha's Birthday" },
    { date: '2027-06-09', name: 'Tuen Ng Festival' },
    { date: '2027-07-01', name: 'HKSAR Establishment Day' },
    { date: '2027-09-16', name: 'The day following Mid-Autumn Festival' },
    { date: '2027-10-01', name: 'National Day' },
    { date: '2027-10-08', name: 'Chung Yeung Festival' },
    { date: '2027-12-25', name: 'Christmas Day' },
    { date: '2027-12-27', name: 'The first weekday after Christmas Day' },
  ],
};

// Loads last year, this year and next year.
// Years with an official list above use it; other years use the free Nager API.
export async function loadHkHolidays(): Promise<Holiday[]> {
  const thisYear = new Date().getFullYear();
  const years = [thisYear - 1, thisYear, thisYear + 1];

  const results = await Promise.all(
    years.map(async (year): Promise<Holiday[]> => {
      if (OFFICIAL_HOLIDAYS[year]) return OFFICIAL_HOLIDAYS[year];
      try {
        const res = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/HK`);
        if (!res.ok) return [];
        const data: { date: string; localName: string; name: string }[] = await res.json();
        return data.map(h => ({ date: h.date, name: h.localName || h.name }));
      } catch {
        return [];
      }
    })
  );

  return results.flat();
}