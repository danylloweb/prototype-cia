const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const experience = fs.readFileSync("assets/js/experience.js", "utf8");
const guest = fs.readFileSync("assets/js/convidado.js", "utf8");
const html = fs.readFileSync("convidado.html", "utf8");

function extract(start, end) {
  const first = experience.indexOf(start);
  const last = experience.indexOf(end, first);
  assert.ok(first >= 0 && last > first);
  return experience.slice(first, last);
}

function element(value = "") {
  const listeners = {};
  const classes = new Set();
  return {
    value, dataset: {}, attributes: {}, textContent: "", children: [],
    classList: {
      toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    setAttribute(name, val) { this.attributes[name] = val; },
    addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
    dispatch(name, event = {}) { (listeners[name] || []).forEach(fn => fn(event)); },
    appendChild(child) { this.children.push(child); },
    replaceChildren() { this.children = []; this.value = ""; },
    focus() { this.focused = true; }
  };
}

function setup({ query = "", response, missingToken = false, missingPlan = false, whatsapp = "5581999999999" } = {}) {
  const units = [
    { id: "avenida-norte", name: "Avenida Norte", city: "Recife", tier: "standard", dbId: 7 },
    { id: "afogados", name: "Afogados", city: "Recife", tier: "exclusive", dbId: 8 },
    { id: "inativa", name: "Inativa", active: false, dbId: 9 }
  ];
  const config = {
    meta: { apiBase: "https://api.example", landingToken: missingToken ? "" : "token", saleWhatsapp: whatsapp },
    planRows: missingPlan ? [] : [
      { id: 11, groupLabel: "Standard", recurring: true },
      { id: 12, groupLabel: "Standard", recurring: false },
      { id: 13, groupLabel: "Exclusive", recurring: false }
    ]
  };
  const data = { activeUnits: () => units.filter(unit => unit.active !== false), get: () => config };
  const name = element("Ana Silva"), phone = element("81996739494"), email = element("ana@example.test");
  const unit = element(), button = element(), error = element(), phoneError = element();
  const form = element();
  const selectors = {
    ".quiz-lead-name": name, ".quiz-lead-phone": phone, ".quiz-lead-email": email,
    "#quizGo": button, "#quizPhoneError": phoneError
  };
  form.querySelector = selector => selector === ".quiz-lead .quiz-invalid"
    ? [name, phone, email].find(el => el.classList.contains("quiz-invalid")) : selectors[selector];
  form.querySelectorAll = () => [name, phone, email];
  const elements = { guestForm: form, guestUnit: unit, quizGo: button, guestError: error, guestPhone: phone };
  const document = { getElementById: id => elements[id], createElement: () => element() };
  const listeners = {};
  const requests = [];
  const window = {
    CDC: { data }, location: { search: query, href: "https://site.test/convidado" },
    fetch: true,
    addEventListener(name, fn) { listeners[name] = fn; }
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [2026, 11, 3, 23, 59])); }
  }
  const context = {
    window, document, w: window, DATA: data, T: null, URL, URLSearchParams, Date: Clock,
    console: { error() {} },
    localStorage: { getItem() { return null; }, setItem() {} },
    showLeadLoading() { return { close() {} }; },
    showLeadSuccess() { assert.fail("convidado deve ir diretamente à anamnese"); },
    fetch(url, options) {
      requests.push({ url, options });
      return typeof response === "function" ? response() : Promise.resolve(response || {
        ok: true, json: () => Promise.resolve({ error: false, data: { url: "/anamnese/codigo" } })
      });
    }
  };
  vm.createContext(context);
  vm.runInContext(extract("  function validLeadPhone", "  function nextDateFor"), context);
  vm.runInContext(extract("  function planRowIdFor", "  function ensureLeadMotionStyles"), context);
  vm.runInContext(extract("  function submitLead", "  function openQuiz"), context);
  window.CDC.exp = { lead: {
    validPhone: context.validLeadPhone, bindFields: context.bindLeadFields,
    collect: context.collectLead, planRowIdFor: context.planRowIdFor, submit: context.submitLead
  } };
  vm.runInContext(guest, context);
  return { units, config, name, phone, email, unit, button, error, form, window, listeners, requests };
}

function submit(env) {
  env.form.dispatch("submit", { preventDefault() {} });
  return new Promise(resolve => setImmediate(resolve));
}

test("página apresenta somente os dados do convidado e não exibe plano ou interesse", () => {
  assert.match(html, /id="guestForm"/);
  assert.match(html, /id="guestUnit"/);
  assert.doesNotMatch(html, /Anual VIP|name="(?:plan|interest|date|time)"/);
  assert.match(html, /data-reload-on-first-load="false"/);
});

test("unidade da URL é selecionada somente se ativa e pode ser alterada", () => {
  const env = setup({ query: "?u=avenida-norte" });
  assert.equal(env.unit.value, "avenida-norte");
  assert.equal(env.unit.children.length, 3);
  env.unit.value = "afogados";
  env.unit.dispatch("change");
  env.listeners["cdc:config-updated"]();
  assert.equal(env.unit.value, "afogados");
  env.units[1].active = false;
  env.listeners["cdc:config-updated"]();
  assert.equal(env.unit.value, "");
  for (const query of ["", "?u=desconhecida", "?u=inativa"]) {
    assert.equal(setup({ query }).unit.value, "", query);
  }
  const delayed = setup({ query: "?u=nova" });
  delayed.units.push({ id: "nova", name: "Nova" });
  delayed.listeners["cdc:config-updated"]();
  assert.equal(delayed.unit.value, "nova");
});

test("envia o payload do convidado com plano anual da unidade e redireciona à anamnese", async () => {
  const env = setup({ query: "?u=avenida-norte" });
  await submit(env);
  assert.equal(env.requests.length, 1);
  const request = env.requests[0];
  assert.equal(request.url, "https://portalvendas.academiaciadocorpo.com/landing/register-trial");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers["X-Landing-Token"], "token");
  assert.deepEqual(JSON.parse(request.options.body), {
    name: "Ana Silva", phone: "81996739494", email: "ana@example.test",
    plan_id: 12, unit_id: 7, interest: "Sou convidado e vim fazer minha aula",
    date: "2026-12-03", time: "23:59"
  });
  assert.equal(env.window.location.href, "/anamnese/codigo");
});

test("exige unidade e dados válidos e recalcula plano após mudar unidade", async () => {
  const env = setup();
  await submit(env);
  assert.match(env.error.textContent, /unidade/i);
  assert.equal(env.requests.length, 0);
  env.unit.value = "afogados";
  env.unit.dispatch("change");
  env.name.value = "A";
  await submit(env);
  assert.equal(env.requests.length, 0);
  env.name.value = "Ana Silva";
  env.email.value = "email-invalido";
  await submit(env);
  assert.equal(env.requests.length, 0);
  env.email.value = "";
  env.phone.value = "8199";
  env.phone.dispatch("input");
  await submit(env);
  assert.equal(env.requests.length, 0);
  env.phone.value = "81996739494";
  env.phone.dispatch("input");
  await submit(env);
  const payload = JSON.parse(env.requests[0].options.body);
  assert.equal(payload.plan_id, 13);
  assert.equal(payload.unit_id, 8);
  assert.equal(payload.email, null);
});

test("falhas do backend e configuração encaminham ao WhatsApp, não à anamnese", async () => {
  const cases = [
    { response: () => Promise.resolve({ ok: false, status: 500 }) },
    { response: () => Promise.reject(new Error("offline")) },
    { response: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ error: false, data: {} }) }) },
    { response: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ error: false, data: { url: "javascript:alert(1)" } }) }) },
    { missingToken: true }, { missingPlan: true }
  ];
  for (const opts of cases) {
    const env = setup({ ...opts, query: "?u=avenida-norte" });
    await submit(env);
    assert.match(env.window.location.href, /^https:\/\/wa\.me\/5581999999999\?text=/);
    assert.match(decodeURIComponent(env.window.location.href), /Sou convidado e vim fazer minha aula/);
    if (opts.missingPlan || opts.missingToken) assert.equal(env.requests.length, 0);
  }
});

test("sem WhatsApp de atendimento, mostra erro e permite tentar novamente", async () => {
  const env = setup({ query: "?u=avenida-norte", missingPlan: true, whatsapp: "" });
  await submit(env);
  assert.match(env.error.textContent, /não foi possível/i);
  assert.equal(env.button.disabled, false);
  assert.equal(env.button.dataset.submitting, "false");
});

test("não envia IDs vazios e libera o formulário ao voltar pelo histórico", async () => {
  const env = setup({ query: "?u=avenida-norte", whatsapp: "" });
  env.units[0].dbId = "";
  await submit(env);
  assert.equal(env.requests.length, 0);
  assert.match(env.error.textContent, /não foi possível/i);
  env.button.dataset.submitting = "true";
  env.button.disabled = true;
  env.listeners.pageshow({ persisted: true });
  assert.equal(env.button.dataset.submitting, "false");
  assert.equal(env.button.disabled, false);
});

test("evita envios duplicados enquanto aguarda resposta", async () => {
  let resolve;
  const env = setup({ query: "?u=avenida-norte", response: () => new Promise(done => { resolve = done; }) });
  env.form.dispatch("submit", { preventDefault() {} });
  env.form.dispatch("submit", { preventDefault() {} });
  assert.equal(env.requests.length, 1);
  assert.equal(env.button.disabled, true);
  resolve({ ok: true, json: () => Promise.resolve({ error: false, data: { url: "/anamnese/codigo" } }) });
  await new Promise(done => setImmediate(done));
  assert.equal(env.window.location.href, "/anamnese/codigo");
});
