const hour = 3600000;
const day = 24 * hour;
const wrap = degrees => (degrees % 360 + 360) % 360;
const radians = Math.PI / 180;
const signs = [
  "Овен", "Телец", "Близнецы", "Рак", "Лев", "Дева",
  "Весы", "Скорпион", "Стрелец", "Козерог", "Водолей", "Рыбы",
];
const phases = [
  "Новолуние", "Растущий серп", "Первая четверть", "Растущая Луна",
  "Полнолуние", "Убывающая Луна", "Последняя четверть", "Убывающий серп",
];
const topics = ["intent", "action", "action", "action", "clarity", "release", "release", "release"];
const formatters = new Map();

function wallTime(instant, zone) {
  if (!formatters.has(zone)) {
    formatters.set(zone, new Intl.DateTimeFormat("sv-SE", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }));
  }
  const { year, month, day, hour, minute, second } = Object.fromEntries(
    formatters.get(zone).formatToParts(instant).map(part => [part.type, part.value]),
  );
  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
}

export function localDate(instant = new Date(), zone = undefined) {
  return wallTime(instant, zone).slice(0, 10);
}

export function moonToday(instant = new Date(), astronomy = globalThis.Astronomy) {
  const angle = astronomy.MoonPhase(instant);
  const illuminated = astronomy.Illumination("Moon", instant).phase_fraction;
  const previous = astronomy.SearchMoonPhase(0, instant, -35);
  if (!previous) throw new Error("Не удалось определить предыдущее новолуние.");
  const age = Math.max(0, (instant - previous.date) / day);
  const phase = Math.round(angle / 45) % 8;
  return {
    phase: phases[phase], topic: topics[phase], illuminated,
    lunarDay: Math.floor(age) + 1, age, waxing: angle < 180,
  };
}

export function birthInstants(date, time, zone) {
  const wall = `${date}T${time}:00`;
  const guess = Date.parse(`${wall}Z`);
  const offsets = new Set();
  for (let delta = -36; delta <= 36; delta += 3) {
    const instant = guess + delta * hour;
    offsets.add(Date.parse(`${wallTime(instant, zone)}Z`) - instant);
  }
  return [...offsets]
    .map(offset => new Date(guess - offset))
    .filter(instant => wallTime(instant, zone) === wall)
    .sort((a, b) => a - b);
}

function localDayBounds(date, zone) {
  const guess = Date.parse(`${date}T00:00:00Z`);
  const search = (low, high, predicate) => {
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      if (predicate(localDate(mid, zone))) high = mid;
      else low = mid;
    }
    return high;
  };
  const start = search(guess - 36 * hour, guess + 36 * hour, value => value >= date);
  if (localDate(start, zone) !== date) {
    throw new Error("В этом городе такой календарной даты не было. Проверьте дату и часовой пояс.");
  }
  return [new Date(start), new Date(search(start, guess + 60 * hour, value => value > date) - 1)];
}

export function ascendant(instant, latitude, longitude, astronomy = globalThis.Astronomy) {
  const sidereal = (astronomy.SiderealTime(instant) * 15 + longitude) * radians;
  const lat = latitude * radians;
  const rotation = astronomy.Rotation_EQD_ECT(instant);
  const vector = (x, y, z) => new astronomy.Vector(x, y, z, astronomy.MakeTime(instant));
  const zenith = astronomy.RotateVector(rotation, vector(
    Math.cos(lat) * Math.cos(sidereal), Math.cos(lat) * Math.sin(sidereal), Math.sin(lat),
  ));
  const east = astronomy.RotateVector(rotation, vector(-Math.sin(sidereal), Math.cos(sidereal), 0));
  let x = -zenith.y;
  let y = zenith.x;
  const eastSide = x * east.x + y * east.y;
  if (Math.abs(eastSide) < 1e-10) return null;
  if (eastSide < 0) {
    x = -x;
    y = -y;
  }
  return wrap(Math.atan2(y, x) / radians);
}

function signOf(longitude) {
  return Math.floor(wrap(longitude) / 30);
}

function position(longitudes) {
  const indices = [...new Set(longitudes.map(signOf))];
  return {
    indices, signs: indices.map(index => signs[index]),
    degrees: longitudes.length === 1 ? wrap(longitudes[0]) : null,
    range: longitudes.length === 2 ? longitudes.map(wrap) : null,
  };
}

export function natalChart(profile, astronomy = globalThis.Astronomy) {
  const { date, time, zone, lat, lon, occurrence } = profile;
  const instants = time ? birthInstants(date, time, zone) : localDayBounds(date, zone);
  if (!instants.length) {
    throw new Error("Этого времени не было из-за перевода часов. Проверьте время рождения.");
  }
  if (instants.length > 1 && time && occurrence === "") {
    throw new Error("Это время повторилось при переводе часов. Выберите первый или второй вариант.");
  }
  const points = time ? [instants[Number(occurrence) || 0] ?? instants[0]] : instants;
  const rising = time ? ascendant(points[0], lat, lon, astronomy) : null;
  return {
    sun: position(points.map(point => astronomy.SunPosition(point).elon)),
    moon: position(points.map(point => astronomy.EclipticGeoMoon(point).lon)),
    rising: rising === null ? null : position([rising]),
    utc: time ? points[0].toISOString() : null,
  };
}
