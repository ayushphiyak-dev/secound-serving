export const byId = id => document.getElementById(id);

export function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(text, className, handler) {
  const node = element("button", className, text);
  node.type = "button";
  node.addEventListener("click", handler);
  return node;
}

export async function api(path, data) {
  const options = data === undefined ? {} : {
    method: "POST",
    headers: {"Content-Type": "application/json", "X-Board-Request": "1"},
    body: JSON.stringify(data)
  };
  let response;
  try { response = await fetch(path, options); }
  catch { throw new Error("The board is offline. Check the connection and try again."); }
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The board server returned an unexpected response. Check Vercel Function Logs and confirm DATABASE_URL is configured.");
  }
  let result;
  try { result = await response.json(); }
  catch { throw new Error("The board server returned invalid JSON. Check Vercel Function Logs."); }
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

export const timeLabel = seconds => {
  const minutes = Math.max(0, Math.ceil(seconds / 60));
  return minutes ? minutes + " min left" : "Window ended";
};

export function openDialog(title, ...children) {
  byId("modal-title").textContent = title;
  byId("dialog-body").replaceChildren(...children);
  if (!byId("dialog").open) byId("dialog").showModal();
}

export function feedback() {
  const node = element("p", "feedback");
  node.setAttribute("role", "status");
  return node;
}

export function selectOptions(values, placeholder) {
  const node = element("select");
  if (placeholder) node.add(new Option(placeholder, ""));
  for (const value of values) node.add(new Option(value, value));
  return node;
}

export function field(label, control) {
  const wrapper = element("label", "field", label);
  wrapper.append(control);
  return wrapper;
}
