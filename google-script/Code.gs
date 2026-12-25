/**
 * STAN ELECTRIC website script.
 *
 * Runs in Google Apps Script, inside the Google account whose calendar takes
 * the bookings. The quote form in index.html calls it to list the free times
 * and to book one, and the Instagram section calls it for the newest posts
 * (see Instagram.gs). See README.md in this folder for setup.
 */

const CONFIG = {
  // "primary" is the account's main calendar. To use another one, paste its
  // Calendar ID from Google Calendar > Settings > Integrate calendar.
  CALENDAR_ID: "primary",

  TIME_ZONE: "America/New_York",
  WORK_DAYS: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  START_TIMES: ["08:00", "10:00", "12:00", "14:00", "16:00"],
  APPOINTMENT_MINUTES: 120,

  // How soon, and how far ahead, a customer can book.
  MIN_NOTICE_MINUTES: 120,
  DAYS_AHEAD: 90,

  // Limits the damage if someone floods the public form with fake requests.
  // Changes to a booking count too, but may go up to twice this number. That
  // keeps the emails under Gmail's limit of 100 a day.
  MAX_BOOKINGS_PER_DAY: 20
};

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Lists the free appointment times, or with ?feed=instagram the newest posts. */
function doGet(e) {
  if (e && e.parameter && e.parameter.feed === "instagram") {
    return respond(() => ({ posts: listInstagramPosts() }));
  }
  return respond(() => ({
    timeZone: CONFIG.TIME_ZONE,
    appointmentMinutes: CONFIG.APPOINTMENT_MINUTES,
    slots: listFreeSlots(getCalendar()).map((start) => start.toISOString())
  }));
}

/** Books an appointment. */
function doPost(e) {
  return respond(() => book(readRequest(e)));
}

/** An error the customer can act on. The form decides what to say from `code`. */
class BookingError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

function respond(action) {
  let result;
  try {
    result = { ok: true, ...action() };
  } catch (error) {
    const expected = error instanceof BookingError;
    if (!expected) console.error(error.stack || error);
    result = { ok: false, code: expected ? error.code : "server_error" };
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function getCalendar() {
  const calendar = CONFIG.CALENDAR_ID === "primary"
    ? CalendarApp.getDefaultCalendar()
    : CalendarApp.getCalendarById(CONFIG.CALENDAR_ID);
  if (!calendar) throw new Error("Calendar not found: " + CONFIG.CALENDAR_ID);
  return calendar;
}

// ---------------------------------------------------------------------------
// Free times
// ---------------------------------------------------------------------------

/** `ignoredEventId` is a booking about to be replaced, so its time counts as free. */
function listFreeSlots(calendar, ignoredEventId) {
  const earliest = Date.now() + CONFIG.MIN_NOTICE_MINUTES * MINUTE_MS;
  const slots = listWorkingSlots().filter((start) => start.getTime() >= earliest);
  if (!slots.length) return [];

  const busy = calendar
    .getEvents(slots[0], slotEnd(slots[slots.length - 1]))
    .filter((event) => blocksTime(event) && event.getId() !== ignoredEventId)
    .map((event) => ({ start: event.getStartTime(), end: event.getEndTime() }));

  return slots.filter((start) =>
    !busy.some((event) => event.start < slotEnd(start) && event.end > start));
}

/** Every start time in the booking window, whether or not it is free. */
function listWorkingSlots() {
  const today = todayKey();
  const slots = [];
  for (let i = 0; i <= CONFIG.DAYS_AHEAD; i++) {
    // Step through the dates in UTC, where every day is 24 hours long.
    const day = new Date(Date.parse(today + "T00:00:00Z") + i * DAY_MS);
    if (!CONFIG.WORK_DAYS.includes(WEEKDAYS[day.getUTCDay()])) continue;

    // Clocks change at 2 AM, so noon has the same UTC offset as every start
    // time. Parsing once per day keeps this fast.
    const date = day.toISOString().slice(0, 10);
    const noon = Utilities.parseDate(date + " 12:00", CONFIG.TIME_ZONE, "yyyy-MM-dd HH:mm");
    CONFIG.START_TIMES.forEach((time) => {
      const [hours, minutes] = time.split(":").map(Number);
      slots.push(new Date(noon.getTime() + ((hours - 12) * 60 + minutes) * MINUTE_MS));
    });
  }
  return slots;
}

/** Events marked "Free" and invitations the owner declined don't block time. */
function blocksTime(event) {
  return event.getTransparency() !== CalendarApp.EventTransparency.TRANSPARENT
    && event.getMyStatus() !== CalendarApp.GuestStatus.NO;
}

function slotEnd(start) {
  return new Date(start.getTime() + CONFIG.APPOINTMENT_MINUTES * MINUTE_MS);
}

// ---------------------------------------------------------------------------
// Booking
// ---------------------------------------------------------------------------

function readRequest(e) {
  let input;
  try {
    input = JSON.parse(e.postData.contents);
  } catch (error) {
    throw new BookingError("invalid_request");
  }

  // Google Calendar treats descriptions as HTML, so < and > are swapped for
  // lookalikes to keep what a customer types as plain text.
  const text = (key, maxLength) => String((input && input[key]) || "")
    .replace(/</g, "‹").replace(/>/g, "›")
    .trim().slice(0, maxLength);

  const request = {
    requestId: text("requestId", 64),
    start: text("start", 40),
    service: text("service", 60),
    task: text("task", 60),
    zip: text("zip", 5),
    details: text("details", 3000),
    name: text("name", 100),
    phone: text("phone", 40),
    email: text("email", 200)
  };

  const valid = request.requestId.length >= 16
    && !isNaN(Date.parse(request.start))
    && request.service && request.task && request.details && request.name
    && /^\d{5}$/.test(request.zip)
    && request.phone.replace(/\D/g, "").length >= 10
    && /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(request.email);
  if (!valid) throw new BookingError("invalid_request");
  return request;
}

function book(request) {
  const start = new Date(request.start);
  const calendar = getCalendar();
  let replaced;

  // One booking at a time, so two customers can't take the same slot.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new BookingError("server_error");
  try {
    // If the customer's connection drops after the event is created, the form
    // sends the same requestId again. An identical repeat is already booked. A
    // changed one replaces the first booking.
    replaced = findBooking(request);
    if (replaced && replaced.fingerprint === fingerprint(request)) {
      // Whether the first try's emails went out isn't known, so don't promise any.
      return confirmation(request, false, false);
    }

    const isFree = listFreeSlots(calendar, replaced && replaced.eventId)
      .some((slot) => slot.getTime() === start.getTime());
    if (!isFree) throw new BookingError("slot_taken");

    const bookedToday = countBookingsToday();
    if (bookedToday >= CONFIG.MAX_BOOKINGS_PER_DAY * (replaced ? 2 : 1)) {
      throw new BookingError("too_many_bookings");
    }

    const event = createEvent(calendar, request, start);
    rememberBooking(request, event);
    saveBookingsToday(bookedToday + 1);
    if (replaced) deleteReplacedEvent(calendar, replaced.eventId);
  } finally {
    lock.releaseLock();
  }

  const told = sendSafely(() => notifyOwner(request, start, replaced));
  const emailed = sendSafely(() => notifyCustomer(request, start, replaced));
  return confirmation(request, told, emailed);
}

/** The appointment is already on the calendar, so a failed email can't fail it. */
function sendSafely(send) {
  try {
    send();
    return true;
  } catch (error) {
    console.error(error.stack || error);
    return false;
  }
}

function confirmation(request, told, emailed) {
  return {
    start: request.start,
    emailed: emailed,
    // Whether the owner's email has a "Text customer" button.
    texted: told && Boolean(toUsNumber(request.phone))
  };
}

/** "(404) 555-0123" becomes "+14045550123". Other countries return "". */
function toUsNumber(phone) {
  if (/\+(?!\s*1)/.test(phone)) return "";
  const digits = phone.replace(/\D/g, "").replace(/^1/, "");
  return /^[2-9]\d{9}$/.test(digits) ? "+1" + digits : "";
}

function createEvent(calendar, request, start) {
  // The customer isn't added as a guest, because Google would then send its own
  // plain invitation on top of the email from notifyCustomer.
  const title = request.service + " – " + request.task + " – " + request.name;
  return calendar.createEvent(title, start, slotEnd(start), {
    description: describe(request),
    location: request.zip
  });
}

function describe(request) {
  return [
    "Service: " + request.service,
    "What you need done: " + request.task,
    "ZIP Code: " + request.zip,
    "Project details: " + request.details,
    "",
    "Name: " + request.name,
    "Phone: " + request.phone,
    "Email: " + request.email
  ].join("\n");
}

/** Finds what this requestId already booked, if anything. */
function findBooking(request) {
  return JSON.parse(CacheService.getScriptCache().get(request.requestId) || "null");
}

function rememberBooking(request, event) {
  const booking = {
    eventId: event.getId(),
    start: request.start,
    fingerprint: fingerprint(request)
  };
  CacheService.getScriptCache().put(request.requestId, JSON.stringify(booking), 21600);
}

function fingerprint(request) {
  return Utilities.base64Encode(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, JSON.stringify(request), Utilities.Charset.UTF_8));
}

function deleteReplacedEvent(calendar, eventId) {
  try {
    const event = calendar.getEventById(eventId);
    if (event) event.deleteEvent();
  } catch (error) {
    // The new booking is already saved, so don't fail it.
    console.error(error.stack || error);
  }
}

function countBookingsToday() {
  const saved = PropertiesService.getScriptProperties().getProperty("bookingCount") || "";
  const [day, count] = saved.split("|");
  return day === todayKey() ? Number(count) : 0;
}

function saveBookingsToday(count) {
  PropertiesService.getScriptProperties().setProperty("bookingCount", todayKey() + "|" + count);
}

function todayKey() {
  return Utilities.formatDate(new Date(), CONFIG.TIME_ZONE, "yyyy-MM-dd");
}
