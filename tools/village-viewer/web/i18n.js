export const language = document.documentElement.lang;
const messages = JSON.parse(document.getElementById("locale-strings").textContent);

export const locale = language === "en" ? "en-US" : "fr-FR";

export function t(key, values = {}) {
  return messages[key].replace(/\{([a-z_]+)\}/g, (_, value) => values[value]);
}

export function api(path, options = {}) {
  // A browser or proxy can replace Accept-Language. Keep the catalogue
  // and validation messages in the same locale as the rendered page.
  const url = new URL(path, location.origin);
  url.searchParams.set("lang", language);
  return fetch(url, { ...options, headers: { ...options.headers, "Accept-Language": language } });
}
