export const language = document.documentElement.lang;
const messages = JSON.parse(document.getElementById("locale-strings").textContent);

export const locale = language === "en" ? "en-US" : "fr-FR";

export function t(key, values = {}) {
  return messages[key].replace(/\{([a-z_]+)\}/g, (_, value) => values[value]);
}

export function api(path, options = {}) {
  return fetch(path, { ...options, headers: { ...options.headers, "Accept-Language": language } });
}
