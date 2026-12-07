(function (w, d) {
  var data = w.CDC.data, lead = w.CDC.exp.lead;
  var form = d.getElementById("guestForm");
  var unitField = d.getElementById("guestUnit");
  var button = d.getElementById("quizGo");
  var error = d.getElementById("guestError");
  var requestedUnit = new URLSearchParams(w.location.search).get("u") || "";
  var userSelected = false;

  function renderUnits() {
    var previous = unitField.value;
    var units = data.activeUnits();
    var desired = userSelected ? previous : requestedUnit;
    unitField.replaceChildren();
    var placeholder = d.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Selecione sua unidade";
    unitField.appendChild(placeholder);
    units.forEach(function (unit) {
      var option = d.createElement("option");
      option.value = unit.id;
      option.textContent = unit.name + (unit.city ? " — " + unit.city : "");
      unitField.appendChild(option);
    });
    unitField.value = units.some(function (unit) { return unit.id === desired; }) ? desired : "";
  }

  function localDateTime(now) {
    function pad(value) { return String(value).padStart(2, "0"); }
    return {
      date: now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()),
      time: pad(now.getHours()) + ":" + pad(now.getMinutes())
    };
  }

  function validUrl(url) {
    if (typeof url !== "string" || !url.trim()) return false;
    try {
      var parsed = new URL(url, w.location.href);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch (err) {
      return false;
    }
  }

  function validId(id) {
    return id != null && String(id).trim() !== "" && Number.isInteger(Number(id)) && Number(id) > 0;
  }

  function fallback(info, unit) {
    var meta = data.get().meta || {};
    var whatsapp = String(meta.saleWhatsapp || "").replace(/\D/g, "");
    if (!whatsapp) {
      error.textContent = "Não foi possível enviar seu cadastro. Confira sua conexão e tente novamente.";
      button.dataset.submitting = "false";
      button.disabled = !lead.validPhone(d.getElementById("guestPhone").value);
      return;
    }
    var lines = [
      "Olá! Sou convidado e vim fazer minha aula. Preciso de ajuda com meu cadastro.",
      "",
      "*Nome:* " + info.name,
      "*WhatsApp:* " + info.phone,
      info.email ? "*E-mail:* " + info.email : "",
      "*Unidade:* " + unit.name,
      "*Data:* " + info.date,
      "*Horário:* " + info.time
    ].filter(Boolean);
    w.location.href = "https://wa.me/" + whatsapp + "?text=" + encodeURIComponent(lines.join("\n"));
  }

  renderUnits();
  w.addEventListener("cdc:config-updated", renderUnits);
  w.addEventListener("pageshow", function (event) {
    if (!event.persisted) return;
    button.dataset.submitting = "false";
    button.disabled = !lead.validPhone(d.getElementById("guestPhone").value);
  });
  unitField.addEventListener("change", function () { userSelected = true; });
  lead.bindFields(form);
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (button.dataset.submitting === "true") return;
    error.textContent = "";
    var person = lead.collect(form);
    if (!person) {
      error.textContent = "Confira seu nome, WhatsApp e e-mail antes de continuar.";
      return;
    }
    var unit = data.activeUnits().filter(function (item) { return item.id === unitField.value; })[0];
    if (!unit) {
      error.textContent = "Selecione uma unidade para continuar.";
      unitField.focus();
      return;
    }
    var when = localDateTime(new Date());
    var info = {
      name: person.name, phone: person.phone, email: person.email,
      unit_id: unit.dbId, unit_slug: unit.id, plan_key: "vip",
      plan_id: lead.planRowIdFor(unit, "vip"),
      visit: true,
      interest: "Sou convidado e vim fazer minha aula", date: when.date, time: when.time
    };
    button.dataset.submitting = "true";
    button.disabled = true;
    var meta = data.get().meta || {};
    if (!validId(info.unit_id) || !validId(info.plan_id) || !meta.apiBase || !meta.landingToken || !w.fetch) {
      console.error("Cadastro de convidado indisponível: configuração da API, unidade ou plano ausente.");
      fallback(info, unit);
      return;
    }
    lead.submit(info, {
      isValidUrl: validUrl,
      onSuccess: function (url) { w.location.href = url; }
    }).then(function (sent) {
      if (!sent) fallback(info, unit);
    });
  });
})(window, document);
