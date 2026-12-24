/**
 * CMS dates are plain YYYY-MM-DD strings. Compare them as strings: parsing them
 * with `new Date()` means UTC midnight, which is the previous day in US time zones.
 */
export function toDateString(year, monthIndex, day) {
  return [year, String(monthIndex + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

export function findBlockedRange(blockedDates, dateString) {
  return blockedDates.find((range) => dateString >= range.startDate && dateString <= range.endDate);
}
