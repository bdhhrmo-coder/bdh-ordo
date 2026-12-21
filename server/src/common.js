// Small shared helpers for routes.
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const bad = msg => new HttpError(400, msg);
export const forbidden = (msg = 'Your role cannot do this.') => new HttpError(403, msg);
export const notFound = (msg = 'Not found.') => new HttpError(404, msg);

/** Wrap async route handlers so errors reach the error middleware. */
export const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = v => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v));

/** Normalise and validate input fields against a spec. Unknown keys are ignored. */
export function clean(body, spec, { partial = false } = {}) {
  const out = {};
  for (const [key, rule] of Object.entries(spec)) {
    if (!(key in (body ?? {}))) {
      if (!partial && rule.required) throw bad(`${rule.label ?? key} is required.`);
      continue;
    }
    let v = body[key];
    if (typeof v === 'string') v = v.trim();
    if (v === '' || v === undefined) v = null;
    if (v === null) {
      if (rule.required) throw bad(`${rule.label ?? key} is required.`);
      out[key] = rule.type === 'text' ? '' : rule.type === 'bool' ? false : null;
      continue;
    }
    switch (rule.type) {
      case 'text': if (typeof v !== 'string') throw bad(`${rule.label ?? key} must be text.`); if (rule.max && v.length > rule.max) throw bad(`${rule.label ?? key} is too long.`); break;
      case 'date': if (!isDate(v)) throw bad(`${rule.label ?? key} must be a date (YYYY-MM-DD).`); break;
      case 'bool': v = v === true || v === 'true'; break;
      case 'int': v = Number(v); if (!Number.isInteger(v) || (rule.min != null && v < rule.min) || (rule.max != null && v > rule.max)) throw bad(`${rule.label ?? key} is out of range.`); break;
      case 'number': v = Number(v); if (!Number.isFinite(v) || (rule.min != null && v < rule.min) || (rule.max != null && v > rule.max)) throw bad(`${rule.label ?? key} must be a number.`); break;
      case 'enum': if (!rule.values.includes(v)) throw bad(`${rule.label ?? key} has an invalid value.`); break;
      case 'uuid': if (!/^[0-9a-f-]{36}$/i.test(v)) throw bad(`${rule.label ?? key} is invalid.`); break;
      default: break;
    }
    out[key] = v;
  }
  return out;
}

export const toCSV = rows =>
  rows.map(r => r.map(v => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n');
