import {api, byId, element, button, timeLabel} from "./ui.js";
import {newListing, listingDetail} from "./forms.js";

const art = {"Bakery":"bakery","Prepared meals":"meals","Produce":"produce"};
const labels = {board:"Rescue board",pickups:"My activity",impact:"Community impact"};
const route = () => Object.hasOwn(labels, location.hash.slice(1)) ? location.hash.slice(1) : "board";
let board, selected = "", area = "", syncAt = 0, sequence = 0;
const now = () => board.now + (Date.now() - syncAt) / 1000;
const isOpen = item => item.state === "open" && item.deadline > now();

function card(item) {
  const node = element("article","pickup");
  const plate = element("div","plate");
  const img = element("img");
  Object.assign(img,{src:"/assets/art/" + art[item.category] + ".webp",alt:"",width:640,height:235});
  const timed = ["open","reserved"].includes(item.state);
  const stamp = element("span","",timed ? timeLabel(item.deadline-now()) : item.state[0].toUpperCase()+item.state.slice(1));
  plate.append(img,stamp);
  const copy = element("div","card-copy");
  const type = [item.category];
  if (item.sample) type.push("Demo");
  if (route() === "pickups") type.push(item.mine ? "Your listing" : "Your pickup", item.state);
  const donor = element("p","donor",item.donor);
  donor.append(element("span","","·"),document.createTextNode(item.area));
  copy.append(element("p","type",type.join(" · ")),element("h3","",item.title),donor);
  const foot = element("div","card-foot");
  const details = button("View pickup","link-btn",() => listingDetail(item,complete));
  details.dataset.offer = item.id;
  details.setAttribute("aria-label","View pickup for " + item.title);
  foot.append(element("span","portion",item.portions+" portions"),details);
  node.append(plate,copy,foot);
  return node;
}

function empty(title,text,cta) {
  const node = element("div","empty");
  node.append(element("h3","",title),element("p","",text));
  if (cta) node.append(cta);
  return node;
}

function showImpact() {
  const metrics = element("div","metrics");
  for (const [key,label] of [["portions","Portions collected"],["rescues","Verified handovers"]]) {
    const metric = element("div","metric");
    metric.append(element("strong","",board.impact.community[key].toLocaleString()),element("p","",label));
    metrics.append(metric);
  }
  const practice = element("section","info-block");
  const {rescues, portions} = board.impact.sample;
  practice.append(element("h3","","Practice collections"),element("p","",
    rescues+" demo handover"+(rescues === 1 ? "" : "s")+" · "+portions+" demo portion"+(portions === 1 ? "" : "s")+". Practice collections are tracked separately."));
  byId("content").replaceChildren(metrics,practice);
}

function render() {
  if (!board) return;
  const focused = document.activeElement?.dataset;
  const page = route();
  byId("hero").hidden = page !== "board";
  byId("page-title").textContent = labels[page];
  document.title = labels[page]+" · Second Serving";
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#"+page) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  byId("area-label").hidden = byId("filters").hidden = page !== "board";
  const content = byId("content");
  content.setAttribute("aria-busy","false");
  const desc = byId("section-description");
  if (page === "impact") {
    desc.textContent = "Portions count once a volunteer confirms the donor’s handover code.";
    showImpact();
    return;
  }
  const offers = page === "board" ? board.offers.filter(isOpen).filter(o => (!area || o.area === area) && (!selected || o.category === selected))
    : board.offers.filter(o => o.mine || o.claimed).sort((a,b) => b.id-a.id);
  if (page === "board") {
    desc.textContent = offers.length + (offers.length === 1 ? " available pickup" : " available pickups") + " · Soonest closing first";
    byId("filters").replaceChildren(...["",...board.categories].map(value => {
      const chip = button(value || "All food","chip",() => {selected = value; render();});
      chip.setAttribute("aria-pressed",String(selected === value));
      chip.dataset.filter = value;
      return chip;
    }));
    const dropdown = byId("area");
    if (dropdown.options.length === 1) for (const value of board.areas) dropdown.add(new Option(value,value));
    dropdown.value = area;
  } else desc.textContent = "Listings you posted and pickups you reserved in this browser.";
  if (offers.length) {
    const grid = element("div","grid");
    grid.append(...offers.map(card));
    content.replaceChildren(grid);
  } else if (page === "pickups") {
    content.replaceChildren(empty("Your activity starts here","Reserve a pickup or post surplus food to see it here.",
      button("Browse rescue board","text-btn",() => { location.hash="board"; })));
  } else {
    const reset = selected || area;
    content.replaceChildren(empty(reset ? "No matching pickups" : "No open pickups yet",reset ? "Try a different area or food type." : "Share a surplus-food listing to open a pickup.",
      button(reset ? "Clear filters" : "Post surplus food","text-btn",() => {if(reset){area="";selected="";render();}else newListing(board,complete);})));
  }
  if (focused?.offer) document.querySelector('[data-offer="'+focused.offer+'"]')?.focus({preventScroll:true});
  if (focused?.filter !== undefined) document.querySelector('[data-filter="'+focused.filter+'"]')?.focus({preventScroll:true});
}

async function refresh() {
  const requestId = ++sequence;
  try {
    const fresh = await api("/api/board");
    if (requestId !== sequence) return;
    board = fresh; syncAt = Date.now(); render();
    if (byId("notice").dataset.network) {
      delete byId("notice").dataset.network;
      byId("notice").textContent = "Board reconnected.";
    }
    byId("post").disabled = false;
  } catch (error) {
    if (requestId !== sequence) return;
    byId("notice").dataset.network = "1";
    byId("notice").replaceChildren(document.createTextNode(error.message+" "),button("Retry","text-btn",refresh));
    if (!board) byId("section-description").textContent = "Waiting for the board to connect.";
    byId("content").setAttribute("aria-busy","false");
  }
}

function complete(text) {
  byId("dialog").close();
  byId("notice").textContent = text;
}

byId("post").disabled = true;
byId("post").addEventListener("click",() => newListing(board,complete));
byId("area").addEventListener("change",event => {area=event.target.value; render();});
document.querySelector(".close").addEventListener("click",() => byId("dialog").close());
byId("dialog").addEventListener("close",() => { if (board) refresh(); });
window.addEventListener("hashchange",() => {byId("notice").textContent="";render();byId("main").focus({preventScroll:true});refresh();});
document.addEventListener("visibilitychange",() => {if (!document.hidden && !byId("dialog").open) refresh();});
setInterval(() => {if (!document.hidden && !byId("dialog").open) refresh();},30000);
refresh();
