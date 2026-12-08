import {api, button, byId, element, feedback, field, openDialog, selectOptions} from "./ui.js";

function input(maxLength, minLength = 0) {
  const control = element("input");
  Object.assign(control, {maxLength, minLength, required: minLength > 0});
  return control;
}

export function newListing(board, complete) {
  const requestId = crypto.randomUUID();
  const form = element("form");
  const noteBox = element("details", "note-entry");
  noteBox.open = true;
  const note = element("textarea");
  note.maxLength = 600;
  note.rows = 3;
  const example = "18 portions of cinnamon swirls from Olive Oven in Indiranagar. Collect at the side counter within 60 minutes.";
  note.placeholder = example;
  const parseFeedback = feedback();
  const sources = element("details", "sources");
  sources.hidden = true;
  const reader = element("select");
  reader.add(new Option("Local food model", "local"));
  if (board.geminiAvailable) reader.add(new Option("Gemini · send this note to Google", "gemini"));
  const names = {title:"Food name", donor:"Donor", pickup:"Pickup point", portions:"Portions",
    area:"Neighbourhood", minutes:"Pickup window", category:"Food type"};
  const controls = {
    title: input(70, 3), donor: input(60, 2), category: selectOptions(board.categories, "Choose type"),
    area: selectOptions(board.areas, "Choose area"), portions: element("input"),
    minutes: selectOptions(board.windows, "Choose window"), pickup: input(140, 3), notes: element("textarea")
  };
  for (const key of ["area","minutes","category"]) controls[key].required = true;
  for (const option of controls.minutes.options) if (option.value) option.text = option.value + " minutes";
  Object.assign(controls.portions, {type: "number", min: 1, max: 1000, step: 1, required: true});
  Object.assign(controls.notes, {rows: 2, maxLength: 350});
  controls.pickup.placeholder = "e.g. Reception desk, east entrance";
  controls.notes.placeholder = "Ingredients, packaging or handling details";
  const suggested = new Set();
  const edited = new Set();
  for (const [key, control] of Object.entries(controls)) {
    control.addEventListener("input", () => { suggested.delete(key); edited.add(key); });
  }
  const parse = button("Extract details", "secondary", async () => {
    parse.disabled = true;
    submit.disabled = true;
    const source = note.value;
    parseFeedback.textContent = "Reading the message…";
    sources.hidden = true;
    try {
      const result = await api("/api/parse", {note: source, reader:reader.value});
      if (note.value !== source) {
        parseFeedback.textContent = "The note changed. Extract again to use the updated text.";
        return;
      }
      for (const key of suggested) controls[key].value = "";
      suggested.clear();
      const list = element("dl", "source-list");
      for (const [key, value] of Object.entries(result.fields)) {
        if (!controls[key] || edited.has(key) || controls[key].value) continue;
        controls[key].value = value;
        suggested.add(key);
        const quote = key === "category"
          ? value + " · Closest training example: “" + result.classification.example + "”"
          : "“" + result.evidence[key] + "”";
        list.append(element("dt","",names[key]),element("dd","",quote));
      }
      const report = suggested.size ? suggested.size + " fields suggested. Review before publishing."
        : "Review the fields below.";
      parseFeedback.textContent = [result.notice, report, ...result.review].filter(Boolean).join(" ");
      sources.replaceChildren(element("summary","","Why these suggestions?"),list);
      sources.hidden = !suggested.size;
    } catch (error) { parseFeedback.textContent = error.message; }
    finally { parse.disabled = false; submit.disabled = false; }
  });
  const exampleButton = button("Use example", "text-btn", () => { note.value = example; note.focus(); });
  const noteActions = element("div", "actions");
  noteActions.append(parse, exampleButton);
  noteBox.append(element("summary", "", "Start from a donor message"),
    element("p","fine","The local model suggests a food type and shows the example behind its choice."),
    field("Paste a food note", note));
  if (board.geminiAvailable) noteBox.append(field("Message reader",reader));
  noteBox.append(noteActions, parseFeedback, sources);
  const pair = (...children) => {const row = element("div", "pair"); row.append(...children); return row;};
  const message = feedback();
  const submit = element("button", "primary", "Publish listing");
  submit.type = "submit";
  form.append(noteBox, field("Food name", controls.title), field("Donor or organisation", controls.donor),
    pair(field("Food type", controls.category), field("Neighbourhood", controls.area)),
    pair(field("Number of portions", controls.portions), field("Pickup within", controls.minutes)),
    field("Pickup instructions", controls.pickup), element("p","fine","Shown to the volunteer after reservation."),
    field("Food notes (optional)", controls.notes), message, submit);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    const data = Object.fromEntries(Object.entries(controls).map(([k, v]) => [k, v.value]));
    data.portions = Number(data.portions);
    data.minutes = Number(data.minutes);
    data.requestId = requestId;
    try {
      await api("/api/offers", data);
      complete("Listing published. Open My activity to manage the handover.");
    } catch (error) { message.textContent = error.message; submit.disabled = false; }
  });
  openDialog("Post surplus food", form);
}

export function listingDetail(item, complete) {
  const box = element("div");
  if (item.sample) box.append(element("p","detail-note","Practice listing with a fictional donor. You can try the entire pickup here."));
  const dl = element("dl","details-grid");
  const pairs = [["Donor",item.donor],["Neighbourhood",item.area],["Quantity",item.portions + " portions"],
    ["Pickup by",new Intl.DateTimeFormat("en-IN",{hour:"numeric",minute:"2-digit",day:"numeric",month:"short",timeZone:"Asia/Kolkata"}).format(item.deadline * 1000) + " IST"],
    ["Status",item.state],["Pickup point",item.pickup || "Revealed after reservation"]];
  for (const [label,value] of pairs) dl.append(element("dt","",label),element("dd","",value));
  box.append(dl);
  if (item.notes) box.append(element("p","detail-note",item.notes));
  if (item.code) {
    const label = item.sample ? "Practice donor’s handover code" : "Give this code to the volunteer at collection";
    box.append(element("p","fine",label),element("p","demo-code",item.code));
  }
  const message = feedback();
  const actions = element("div","actions");
  async function mutate(action, data, success) {
    const buttons = box.querySelectorAll("button");
    buttons.forEach(b => b.disabled = true);
    try {
      await api("/api/offers/" + item.id + "/" + action, data);
      complete(success);
    } catch (error) { message.textContent = error.message; }
    finally { buttons.forEach(b => b.disabled = false); }
  }
  if (item.state === "open" && !item.mine) {
    actions.append(button("Reserve pickup","primary",() => mutate("reserve", {}, "Pickup reserved. Open My activity for the collection details.")));
  }
  if (item.state === "open" && item.mine) {
    actions.append(button("Withdraw listing","secondary",() => {
      message.textContent = "Withdrawing removes this listing from the rescue board.";
      actions.replaceChildren(button("Confirm withdrawal","primary",() => mutate("withdraw", {}, "Listing withdrawn.")),
        button("Keep listing","secondary",() => listingDetail(item, complete)));
    }));
  }
  if (item.state === "reserved" && item.claimed) {
    const form = element("form");
    const code = input(6,6);
    Object.assign(code, {inputMode:"numeric", pattern:"[0-9]{6}", autocomplete:"off"});
    const confirm = element("button","primary","Confirm collection");
    confirm.type = "submit";
    form.append(field("6-digit code from the donor",code),confirm);
    form.addEventListener("submit",e => {e.preventDefault(); if (!confirm.disabled) mutate("collect",{code:code.value},"Collection confirmed. The impact totals are updated.");});
    box.append(form);
    actions.append(button("Release reservation","text-btn",() => mutate("release",{},"Reservation released. The listing is available again.")));
  }
  box.append(message,actions);
  openDialog(item.title,box);
}
