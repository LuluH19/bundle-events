/** Navitia station id, e.g. `stop_area:SNCF:87686006` or `stop_area:SNC:FR::LMU:<uuid>:`. */
export function isStopAreaId(value: string | null): value is string {
  return !!value && /^stop_area:[\w:.-]{1,120}$/.test(value);
}
