/**
 * Lead relay for the conference get-in-touch page (last resort).
 *
 * The page sends leads straight to HubSpot and to the backup Google Form. Some
 * corporate networks, privacy browsers and ad blockers block those services.
 * They almost never block phizzle.com itself, so when the page can't reach one
 * of them it hands the lead to this function, which sends it on from Netlify's
 * servers, where the visitor's network can't interfere.
 *
 * File location in the site repo: netlify/functions/lead-relay.js
 * The page calls it at: /.netlify/functions/lead-relay
 * No API keys or settings needed. Node 18+ (Netlify's default) provides fetch.
 */

const HUBSPOT_PORTAL_ID = '8070371';
const LEAD_FORM_ID = '24515c9a-c453-4d31-af1a-7c28742d5b44';
const DEMO_FORM_ID = '48fc0c12-f623-426c-8359-9c023bbb0832';
const BROCHURE_FORM_ID = '45e5f695-e658-4c2e-a872-9900d4bf4427';
const CONTACT_FORM_ID = '075fc548-0b96-43c5-ac97-76ac0695175e';
const NEWSLETTER_FORM_ID = '3e6b3924-7687-4868-a125-de672f12113b';
const POC_FORM_ID = '157c3019-c97e-41fc-9b8c-f441065b6302';
const INSTRUMENT_FORM_ID = '12f7f85c-c65b-4351-aafb-7c1a3fbc885f';
// HubSpot "LabWare Loop" form ID (same one as on the LabWare Loop page). While it's empty, LabWare Loop
// requests still go to the backup Sheet and Netlify Forms, marked "NOT in HubSpot".
const LABWARE_FORM_ID = '9c91c5f2-98d1-4786-91ef-8a2a4c02e815';
const LABWARE_KEY = 'labware-loop';
// HubSpot forms this relay will send to, and the Netlify Forms copy each one uses
const FORMS = {
  [LEAD_FORM_ID]: { name: 'Get in Touch', netlifyForm: 'lead-fallback', pageName: 'Lead Capture' },
  [DEMO_FORM_ID]: { name: 'Request a Demo', netlifyForm: 'demo-fallback', pageName: 'Request a Demo - Phizzle' },
  [BROCHURE_FORM_ID]: { name: 'Brochure Download', netlifyForm: 'brochure-fallback', pageName: 'IT White Paper Request' },
  [CONTACT_FORM_ID]: { name: 'Contact Us', netlifyForm: 'contact-fallback', pageName: 'Contact Us' },
  [NEWSLETTER_FORM_ID]: { name: 'Newsletter', netlifyForm: 'newsletter-fallback', pageName: 'Newsletter sign-up' },
  [POC_FORM_ID]: { name: 'POC in a Box', netlifyForm: 'poc-fallback', pageName: 'POC in a Box Input Form - Phizzle' },
  [INSTRUMENT_FORM_ID]: { name: 'Instrument Request', netlifyForm: 'instrument-fallback', pageName: 'Instrument Request - Phizzle' },
  // The page sends the HubSpot form ID once it's set, or 'labware-loop' before that
  [LABWARE_KEY]: { name: 'LabWare Loop', netlifyForm: 'labware-fallback', pageName: 'LabWare Loop', hubspotId: LABWARE_FORM_ID }
};
if (LABWARE_FORM_ID) FORMS[LABWARE_FORM_ID] = FORMS[LABWARE_KEY];
// The HubSpot form a request goes to ('' = none set up yet)
function hubspotFormFor(formId) {
  return FORMS[formId] && FORMS[formId].hubspotId !== undefined ? FORMS[formId].hubspotId : formId;
}

// POC in a Box: shipping and instrument details. The backup Sheet has no columns for these, so they
// go into its Message column as "Label: value" lines (the same format the page uses).
const POC_SUMMARY_FIELDS = [
  ['Street address', 'address'], ['Address line 2', 'address_line2'], ['City', 'city'],
  ['State / Province', 'state'], ['ZIP / Postal code', 'zip'], ['Country', 'country'],
  ['Delivery notes', 'delivery_notes'],
  ['Edge Puck 1 instrument', 'poc_instrument_1'], ['Edge Puck 1 other instrument', 'poc_instrument_1_other'],
  ['Edge Puck 1 serial number', 'poc_instrument_1_serial_number'], ['Edge Puck 1 site name', 'poc_site_name_1'],
  ['Edge Puck 1 site details', 'poc_site_details_1'], ['Edge Puck 1 timezone', 'poc_timezone_1'],
  ['Edge Puck 2 instrument', 'poc_instrument_2'], ['Edge Puck 2 other instrument', 'poc_instrument_2_other'],
  ['Edge Puck 2 serial number', 'poc_instrument_2_serial_number'], ['Edge Puck 2 site name', 'poc_site_name_2'],
  ['Edge Puck 2 site details', 'poc_site_details_2'], ['Edge Puck 2 timezone', 'poc_timezone_2']
];
function pocSummary(values) {
  return POC_SUMMARY_FIELDS
    .filter(([, key]) => values[key])
    .map(([label, key]) => label + ': ' + String(values[key]).replace(/\s*\n\s*/g, ' / '))
    .join('\n');
}
// Instrument request: same idea, the instrument details go into the backup Sheet's Message column
const TIMELINE_LABELS = {
  urgent: 'Urgent - Need this ASAP',
  planning: 'Planning - Within the next 3-6 months',
  exploring: 'Just Exploring - No immediate timeline'
};
function instrumentSummary(values) {
  return [
    ['Manufacturer', values.instrument_manufacturer],
    ['Model', values.instrument_model],
    ['Units', values.how_many_units],
    ['Timeline', TIMELINE_LABELS[values.timeline] || values.timeline],
    ['Use case', values.primary_use_case]
  ].filter(r => r[1]).map(r => r[0] + ': ' + String(r[1]).replace(/\s*\n\s*/g, ' / ')).join('\n');
}
// LabWare Loop: request type and LabWare customer answer go into the backup Sheet's Message column
function labwareRequestLabel(intents) {
  const demo = intents.includes('demo'), sheet = intents.includes('one-sheeter');
  return demo && sheet ? 'Demo and one-sheeter' : demo ? 'Demo' : sheet ? 'One-sheeter' : '';
}
function labwareSummary(values) {
  const customer = values.labware_customer ? values.labware_customer.charAt(0).toUpperCase() + values.labware_customer.slice(1) : '';
  return [['Request', values.request || values.labware_loop_request], ['LabWare customer', customer]]
    .filter(r => r[1]).map(r => r[0] + ': ' + r[1]).join('\n');
}
const BACKUP_FORM_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSfLG4keTbK34yn_DIKp8uD4hLb34dcjYQXczEptqzNLSg0GDw/formResponse';
const BACKUP_FORM_FIELDS = {
  form: 'entry.516863202',
  hubspot: 'entry.1581862950',
  firstname: 'entry.1323290399',
  lastname: 'entry.953833378',
  email: 'entry.2060112685',
  company: 'entry.102944365',
  jobtitle: 'entry.1516065853',
  phone: 'entry.580761313',
  project_stage: 'entry.1342341611',
  solutions_of_interest: 'entry.1650683835',
  message: 'entry.1502109527',
  marketing_opt_in: 'entry.2012500422',
  page: 'entry.1260589540',
  id: 'entry.392642089'
};

// Only accept leads sent from Phizzle's own pages
const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?phizzle\.com$/i, /^https:\/\/[a-z0-9-]+--[a-z0-9-]+\.netlify\.app$/i, /^https:\/\/[a-z0-9-]+\.netlify\.app$/i];

// HubSpot properties the page sends; anything else is ignored
const HUBSPOT_FIELDS = ['firstname', 'lastname', 'email', 'company', 'jobtitle', 'phone', 'project_stage', 'demo_request_date', 'message', 'marketing_opt_in', 'hs_lead_status', 'lifecyclestage',
  'address', 'address_line2', 'city', 'state', 'zip', 'country', 'delivery_notes',
  'poc_instrument_1', 'poc_instrument_1_other', 'poc_instrument_1_serial_number', 'poc_site_name_1', 'poc_site_details_1', 'poc_timezone_1',
  'poc_instrument_2', 'poc_instrument_2_other', 'poc_instrument_2_serial_number', 'poc_site_name_2', 'poc_site_details_2', 'poc_timezone_2',
  'instrument_manufacturer', 'instrument_model', 'how_many_units', 'primary_use_case', 'timeline',
  'request', 'labware_customer'];

// The backup Sheet has no demo date column, so the date goes at the top of the message
function backupMessage(values) {
  const date = values.demo_request_date ? 'Requested demo date: ' + values.demo_request_date : '';
  return [date, values.message || ''].filter(Boolean).join('\n\n');
}

function reply(statusCode, body, origin) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' } : {})
    },
    body: JSON.stringify(body)
  };
}

async function withTimeout(promise, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timed out')), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

async function sendToHubSpot(fields, context, formId) {
  if (formId === '') return { ok: false, detail: 'no HubSpot form set up yet' };
  try {
    const response = await withTimeout(fetch(
      `https://api.hsforms.com/submissions/v3/integration/submit/${HUBSPOT_PORTAL_ID}/${formId || LEAD_FORM_ID}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields, context }) }
    ), 12000);
    if (response.ok) return { ok: true, detail: 'accepted (via phizzle.com relay)' };
    const data = await response.json().catch(() => ({}));
    const reasons = (data.errors || []).map(e => e.message).join(' | ');
    return { ok: false, detail: `rejected (${response.status}) via relay: ${reasons || data.message || 'no details'}` };
  } catch (error) {
    return { ok: false, detail: 'relay could not reach HubSpot: ' + error.message };
  }
}

async function saveToBackup(values) {
  values = Object.assign({}, values, { message: backupMessage(values) });
  const body = new URLSearchParams();
  Object.keys(BACKUP_FORM_FIELDS).forEach(key => {
    if (values[key] !== undefined && values[key] !== '') {
      body.append(BACKUP_FORM_FIELDS[key], String(values[key]).slice(0, 5000));
    }
  });
  try {
    const response = await withTimeout(fetch(BACKUP_FORM_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      redirect: 'manual'
    }), 12000);
    // Google answers 200 (or a redirect to the "response recorded" page) when the row is saved
    return response.status === 200 || (response.status >= 300 && response.status < 400);
  } catch (error) {
    return false;
  }
}

// Third copy in Netlify Forms (same "lead-fallback" / "demo-fallback" form the page uses)
async function saveToNetlifyForms(siteUrl, values, netlifyForm) {
  if (!siteUrl) return false;
  const body = new URLSearchParams({ 'form-name': netlifyForm || 'lead-fallback' });
  const keys = netlifyForm === 'demo-fallback'
    ? ['firstname', 'lastname', 'company', 'email', 'phone', 'demo_request_date', 'message', 'marketing_opt_in', 'page', 'submission_id']
    : netlifyForm === 'brochure-fallback'
      ? ['firstname', 'lastname', 'email', 'company', 'jobtitle', 'marketing_opt_in', 'page', 'submission_id']
    : netlifyForm === 'contact-fallback'
      ? ['firstname', 'lastname', 'company', 'email', 'phone', 'message', 'marketing_opt_in', 'page', 'submission_id']
    : netlifyForm === 'newsletter-fallback'
      ? ['email', 'page', 'submission_id']
    : netlifyForm === 'labware-fallback'
      ? ['request_type', 'labware_customer', 'firstname', 'lastname', 'email', 'jobtitle', 'page', 'submission_id']
    : netlifyForm === 'instrument-fallback'
      ? ['firstname', 'lastname', 'email', 'company', 'phone', 'instrument_manufacturer', 'instrument_model', 'how_many_units', 'primary_use_case', 'timeline', 'page', 'submission_id']
      : ['firstname', 'lastname', 'email', 'phone', 'project_stage', 'message', 'marketing_opt_in', 'page', 'submission_id'];
  keys
    .forEach(k => { if (values[k]) body.append(k, String(values[k]).slice(0, 5000)); });
  try {
    const response = await withTimeout(fetch(siteUrl.replace(/\/$/, '') + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    }), 12000);
    return response.ok;
  } catch (error) {
    return false;
  }
}

// Work email only (same list as the pages). Checked here too, because bots can post to this
// function directly and skip the page's own check. The newsletter still takes any address.
const PERSONAL_EMAIL_PROVIDERS = ['gmail', 'googlemail', 'yahoo', 'ymail', 'rocketmail', 'hotmail', 'outlook',
  'live', 'msn', 'aol', 'icloud', 'protonmail', 'gmx', 'yandex', 'zohomail', 'tutanota', 'qq', '163', '126'];
const PERSONAL_EMAIL_DOMAINS = ['me.com', 'mac.com', 'aim.com', 'mail.com', 'mail.ru', 'proton.me', 'pm.me', 'hey.com',
  'fastmail.com', 'att.net', 'sbcglobal.net', 'bellsouth.net', 'verizon.net', 'comcast.net', 'cox.net', 'charter.net',
  'earthlink.net', 'juno.com', 'naver.com', 'uol.com.br', 'bol.com.br', 'terra.com.br', 'ig.com.br'];
const PERSONAL_EMAIL_PATTERN = new RegExp('@(?:(?:' + PERSONAL_EMAIL_PROVIDERS.join('|') + ')(?:\\.[a-z]{2,3}(?:\\.[a-z]{2})?)?|' +
  PERSONAL_EMAIL_DOMAINS.map(d => d.replace(/\./g, '\\.')).join('|') + ')$', 'i');
function isPersonalEmail(value) { return PERSONAL_EMAIL_PATTERN.test(String(value || '').trim()); }

// Plain page shown when the form was sent without the page's JavaScript running
function htmlPage(ok, okText, okTitle) {
  const title = ok ? (okTitle || 'Thanks for reaching out!') : 'Sorry, something went wrong';
  const text = ok
    ? (okText || 'A member of the Phizzle team will reach out in the next 24 hours.')
    : 'We couldn\'t confirm your request went through. Please email us at <a href="mailto:sales@phizzle.com">sales@phizzle.com</a>.';
  return {
    statusCode: ok ? 200 : 502,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    body: '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<meta name="robots" content="noindex"><title>Get in Touch - Phizzle</title></head>' +
      '<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;background:#e8edf1;color:#1f2937">' +
      '<div style="background:#30444D;height:48px"></div>' +
      '<div style="max-width:560px;margin:40px auto;padding:32px 24px;background:#fff;border-radius:12px;text-align:center">' +
      '<h1 style="font-size:1.4rem;margin:0 0 12px">' + title + '</h1><p style="color:#6b7280;line-height:1.6;margin:0">' + text + '</p></div></body></html>'
  };
}

// The page's form, sent by the browser itself (the page's code didn't run): plain form fields
async function handlePlainFormPost(event, origin) {
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
  const form = new URLSearchParams(raw);
  const get = k => String(form.get(k) || '').trim().slice(0, 5000);
  const formType = get('formType');
  const isDemo = formType === 'demo';
  const isBrochure = formType === 'brochure';
  const isContact = formType === 'contact';
  const isNewsletter = formType === 'newsletter';
  const isInstrument = formType === 'instrument';
  const isLabware = formType === 'labware';
  // Spam trap filled in: show the normal thank-you, send nothing
  if (get('website')) return htmlPage(true);
  const formId = isLabware ? LABWARE_KEY : isInstrument ? INSTRUMENT_FORM_ID : isDemo ? DEMO_FORM_ID : isBrochure ? BROCHURE_FORM_ID : isContact ? CONTACT_FORM_ID
    : isNewsletter ? NEWSLETTER_FORM_ID : LEAD_FORM_ID;

  // Newsletter sign-ups are subscribers, not leads: just the email
  const fieldMap = isNewsletter ? {
    email: get('email')
  } : isLabware ? {
    firstname: get('firstName'),
    lastname: get('lastName'),
    email: get('email'),
    jobtitle: get('jobtitle'),
    request: labwareRequestLabel(form.getAll('intent')),
    labware_customer: get('labwareCustomer').toLowerCase()
  } : isInstrument ? {
    firstname: get('firstName'),
    lastname: get('lastName'),
    email: get('email'),
    company: get('company'),
    phone: get('phone'),
    instrument_manufacturer: get('manufacturer'),
    instrument_model: get('model'),
    how_many_units: get('units'),
    primary_use_case: get('application'),
    timeline: get('timeline')
  } : isContact ? {
    firstname: get('firstName'),
    lastname: get('lastName'),
    company: get('companyName'),
    email: get('email'),
    phone: get('phoneNumber'),
    message: get('message'),
    hs_lead_status: 'NEW',
    lifecyclestage: 'lead'
  } : isBrochure ? {
    firstname: get('firstname'),
    lastname: get('lastname'),
    email: get('email'),
    company: get('company'),
    jobtitle: get('jobtitle'),
    hs_lead_status: 'NEW',
    lifecyclestage: 'lead'
  } : isDemo ? {
    firstname: get('firstName'),
    lastname: get('lastName'),
    company: get('companyName'),
    email: get('email'),
    phone: get('phone'),
    // The page fills seminarDate in; without the page's code, build it from the month/day/year boxes
    demo_request_date: get('seminarDate') || ((get('seminarYear') && get('seminarMonth') && get('seminarDay'))
      ? get('seminarYear') + '-' + get('seminarMonth') + '-' + get('seminarDay') : ''),
    message: get('message'),
    hs_lead_status: 'NEW',
    lifecyclestage: 'lead'
  } : {
    firstname: get('firstName'),
    lastname: get('lastName'),
    email: get('email'),
    phone: get('phoneNumber'),
    project_stage: get('projectStage'),
    message: (get('projectStage') === 'Other' && get('projectStageOther'))
      ? 'Buying process (other): ' + get('projectStageOther') + (get('message') ? '\n\n' + get('message') : '')
      : get('message'),
    hs_lead_status: 'NEW',
    lifecyclestage: 'lead'
  };
  if (form.get('communications') || form.get('marketingEmails') || form.get('marketing')) fieldMap.marketing_opt_in = 'true';
  Object.keys(fieldMap).forEach(k => { if (!fieldMap[k]) delete fieldMap[k]; });
  if (!fieldMap.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fieldMap.email)) return htmlPage(false);
  if (!isNewsletter && isPersonalEmail(fieldMap.email)) {
    console.log('lead-relay (no JS): blocked personal email for ' + (FORMS[formId] || {}).name);
    return workEmailPage();
  }

  const id = 'nojs-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const page = String(event.headers.referer || event.headers.Referer || origin || '').slice(0, 500);
  const context = { pageUri: page, pageName: FORMS[formId].pageName + ' (no JavaScript)' };
  const ip = event.headers['x-nf-client-connection-ip'] || '';
  if (ip) context.ipAddress = ip;

  // All three are tried, each regardless of the others
  const hubspot = await sendToHubSpot(Object.keys(fieldMap).map(name => ({ name, value: fieldMap[name] })), context, hubspotFormFor(formId));
  const [backup, netlify] = await Promise.all([
    saveToBackup(Object.assign({}, fieldMap, isInstrument ? { message: instrumentSummary(fieldMap) }
      : isLabware ? { message: labwareSummary(fieldMap) } : {}, { form: FORMS[formId].name, hubspot: hubspot.ok ? 'accepted' : hubspot.detail, page: page, id: id })),
    saveToNetlifyForms(process.env.URL || origin, Object.assign({}, fieldMap,
      { request_type: fieldMap.request, page: page, submission_id: id }), FORMS[formId].netlifyForm)
  ]);

  console.log(`lead-relay ${id} (no JS): hubspot=${hubspot.ok ? 'ok' : hubspot.detail} backup=${backup} netlify=${netlify}`);
  return htmlPage(hubspot.ok || backup || netlify,
    isBrochure ? 'We\'ve got your request, and the one-pager will be emailed to you shortly.'
      : isNewsletter ? 'You\'re subscribed to Phizzle news and insights.'
      : isInstrument ? 'Thank you for your instrument connector request. Our team will review it and get back to you within 2 business days.'
      : isLabware ? ({
        'Demo and one-sheeter': 'We\'ve got your request. We\'ll email you the one-sheeter shortly, and our team will reach out to schedule your demo.',
        'One-sheeter': 'We\'ve got your request, and we\'ll email you the one-sheeter shortly.'
      }[fieldMap.request] || 'We\'ve got your request, and our team will reach out to schedule your demo.') : '',
    isNewsletter ? 'Thanks for subscribing!' : isInstrument ? 'Request Submitted!' : '');
}

// Shown (no-JS path) when a personal address is used on a lead form
function workEmailPage() {
  return {
    statusCode: 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
    body: '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<meta name="robots" content="noindex"><title>Please use your work email - Phizzle</title></head>' +
      '<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;background:#EAEAEA;color:#202022">' +
      '<div style="background:#30444D;height:48px"></div>' +
      '<div style="max-width:560px;margin:40px auto;padding:32px 24px;background:#fff;border-radius:12px;text-align:center">' +
      '<h1 style="font-size:1.4rem;margin:0 0 12px">Please use your work email</h1>' +
      '<p style="color:#B91C1C;line-height:1.6;margin:0 0 16px">Personal email addresses (like Gmail, Yahoo, or Outlook) can\'t be used for this request.</p>' +
      '<p style="color:#74655E;line-height:1.6;margin:0"><a href="javascript:history.back()" style="color:#436C79">Go back</a> and enter your work email.</p></div></body></html>'
  };
}

exports.handler = async (event) => {
  const origin = event.headers.origin || event.headers.Origin || '';
  const allowed = ALLOWED_ORIGINS.some(re => re.test(origin));

  if (event.httpMethod === 'OPTIONS') {
    return allowed
      ? { statusCode: 204, headers: { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' }, body: '' }
      : { statusCode: 403, body: '' };
  }
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST only' });
  if (origin && !allowed) return reply(403, { error: 'origin not allowed' });
  if ((event.body || '').length > 20000) return reply(413, { error: 'too large' });

  const contentType = String(event.headers['content-type'] || event.headers['Content-Type'] || '');
  if (/application\/x-www-form-urlencoded/i.test(contentType)) return handlePlainFormPost(event, origin);

  let payload;
  try {
    payload = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : (event.body || '{}'));
  } catch (error) {
    return reply(400, { error: 'invalid JSON' }, allowed ? origin : '');
  }

  // Spam trap filled in: say OK, do nothing
  if (payload.website) return reply(200, { hubspot: { ok: true, detail: 'ignored' }, backup: true }, allowed ? origin : '');

  const fieldMap = {};
  (Array.isArray(payload.fields) ? payload.fields : []).forEach(f => {
    if (f && HUBSPOT_FIELDS.includes(f.name) && f.value !== undefined && f.value !== '') {
      fieldMap[f.name] = String(f.value).slice(0, 5000);
    }
  });
  if (!fieldMap.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fieldMap.email)) {
    return reply(400, { error: 'email missing or invalid' }, allowed ? origin : '');
  }

  const formId = payload.formId ? String(payload.formId) : LEAD_FORM_ID;
  if (!FORMS[formId]) return reply(400, { error: 'unknown form' }, allowed ? origin : '');
  if (formId !== NEWSLETTER_FORM_ID && isPersonalEmail(fieldMap.email)) {
    console.log('lead-relay: blocked personal email for ' + FORMS[formId].name);
    return reply(400, { error: 'work email required' }, allowed ? origin : '');
  }

  const id = String(payload.id || '').slice(0, 64) || 'relay-' + Date.now().toString(36);
  const page = String(payload.page || '').slice(0, 500);
  const formName = String(payload.form || FORMS[formId].name).slice(0, 100);

  // 1. HubSpot, unless the page already got it there
  let hubspot = { ok: !!payload.hubspotAlreadyAccepted, detail: payload.hubspotAlreadyAccepted ? 'accepted' : '' };
  if (!payload.hubspotAlreadyAccepted) {
    const context = { pageUri: page, pageName: String(payload.pageName || FORMS[formId].pageName) };
    if (payload.hutk) context.hutk = String(payload.hutk).slice(0, 100);
    const ip = event.headers['x-nf-client-connection-ip'] || '';
    if (ip) context.ipAddress = ip;
    hubspot = await sendToHubSpot(Object.keys(fieldMap).map(name => ({ name, value: fieldMap[name] })), context, hubspotFormFor(formId));
  }

  // 2. Backup row with the final HubSpot result, unless the page already saved one
  let backup = true;
  if (payload.needBackup) {
    backup = await saveToBackup(Object.assign({}, fieldMap, formId === POC_FORM_ID ? { message: pocSummary(fieldMap) }
      : formId === INSTRUMENT_FORM_ID ? { message: instrumentSummary(fieldMap) }
      : FORMS[formId] === FORMS[LABWARE_KEY] ? { message: labwareSummary(fieldMap) } : {}, {
      form: formName,
      hubspot: hubspot.ok ? 'accepted' : hubspot.detail,
      page: page,
      id: id
    }));
  }

  console.log(`lead-relay ${id}: hubspot=${hubspot.ok ? 'ok' : hubspot.detail} backup=${backup}`);
  return reply(200, { hubspot, backup }, allowed ? origin : '');
};
