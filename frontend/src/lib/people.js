// Helpers for the people directory (requesters and team members).

const digits = (value) => String(value || "").replace(/\D/g, "");

/** "(11) 98765-4321" / "(11) 3456-7890" for Brazilian numbers; anything else is left as typed. */
export function formatPhone(value) {
  const d = digits(value);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return String(value || "").trim();
}

/** wa.me link for a phone number (Brazil +55 assumed for 10–11 digit numbers), or null. */
export function whatsappLink(value) {
  const d = digits(value);
  if (d.length < 10) return null;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}`;
}

const sameName = (a, b) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();

/**
 * What each person did, from the request list: requests they asked for and team work
 * (count, total paid to them, last service). Keyed by person id.
 */
export function activityByPerson(people, requests) {
  const result = new Map(people.map((p) => [p.id, { asRequester: 0, asTeam: 0, earned: 0, lastService: "" }]));
  const byName = new Map(people.map((p) => [p.name.trim().toLowerCase(), p.id]));
  const idFor = (id, name) => (id != null && result.has(id) ? id : byName.get((name || "").trim().toLowerCase()));

  requests.forEach((request) => {
    const date = request.serviceDate || "";
    const touch = (entry) => { if (date > entry.lastService) entry.lastService = date; };
    const requesterId = idFor(request.requesterPersonId, request.requester);
    if (requesterId != null) {
      const entry = result.get(requesterId);
      entry.asRequester += 1;
      touch(entry);
    }
    (request.team || []).forEach((member) => {
      const memberId = idFor(member.personId, member.personName);
      if (memberId == null) return;
      const entry = result.get(memberId);
      entry.asTeam += 1;
      entry.earned += Number(member.amount || 0);
      touch(entry);
    });
  });
  return result;
}

export const findPersonByName = (people, name) => people.find((p) => sameName(p.name, name));
