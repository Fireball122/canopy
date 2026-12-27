type WeekInfo = { firstDay: number };
type LocaleWithWeek = Intl.Locale & { weekInfo?: WeekInfo; getWeekInfo?: () => WeekInfo };

const FAHRENHEIT_REGIONS = ['US', 'PR', 'GU', 'VI', 'BS', 'BZ', 'KY', 'LR', 'PW', 'FM', 'MH'];

const userLanguage = (): string => globalThis.navigator?.language || 'en-GB';

const regionOf = (tag: string): string => new Intl.Locale(tag).maximize().region ?? '';

/** First-run defaults from the Windows language WebView2 reports; saved choices always win. */
export function regionDefaults(tag: string = userLanguage()): {
  clockFormat: '12h' | '24h';
  calendarFirstDay: 'sunday' | 'monday';
  temperatureUnit: 'fahrenheit' | 'celsius';
} {
  const locale = new Intl.Locale(tag) as LocaleWithWeek;
  const week = locale.getWeekInfo?.() ?? locale.weekInfo;
  const { hour12 } = new Intl.DateTimeFormat(tag, { hour: 'numeric' }).resolvedOptions();
  return {
    clockFormat: hour12 ? '12h' : '24h',
    calendarFirstDay: week?.firstDay === 7 ? 'sunday' : 'monday',
    temperatureUnit: FAHRENHEIT_REGIONS.includes(regionOf(tag)) ? 'fahrenheit' : 'celsius',
  };
}

/** The UK reads temperatures in Celsius but wind in miles per hour. */
export function windUnitFor(
  temperatureUnit: 'fahrenheit' | 'celsius',
  tag: string = userLanguage(),
): 'mph' | 'km/h' {
  return temperatureUnit === 'fahrenheit' || regionOf(tag) === 'GB' ? 'mph' : 'km/h';
}
