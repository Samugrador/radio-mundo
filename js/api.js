// API pública do Radio Browser: https://docs.radio-browser.info/

const BOOTSTRAP_SERVERS = [
  "https://de1.api.radio-browser.info",
  "https://nl1.api.radio-browser.info"
];

export const SPECIAL_FILTERS = Object.freeze({
  MUSIC: "__music__",
  NO_TAGS: "__no_tags__",
  RELIGION: "__religion__"
});

// Validação de URLs e metadados recebidos do diretório colaborativo.

// Hosts com problemas conhecidos de autenticação ou reprodução.
// Os subdomínios desses hosts também são bloqueados.
export const BLOCKED_HOSTS = Object.freeze([
  "f108.fabricahost.com.br"
]);

// Serviços de DNS curinga podem resolver nomes arbitrários para endereços da rede local.
const WILDCARD_DNS_HOSTS = Object.freeze([
  "nip.io", "sslip.io", "xip.io", "localtest.me", "lvh.me", "traefik.me", "local.gd", "vcap.me"
]);

// Normaliza nomes de host antes de aplicar as regras de validação.
const normalizeHost = (host) => String(host ?? "").toLowerCase().replace(/\.+$/, "");

const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/;
const PRIVATE_SUFFIXES = [
  ".localhost", ".local", ".localdomain", ".internal", ".intranet", ".private",
  ".lan", ".home", ".home.arpa", ".corp"
];
const STATION_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_URL_LENGTH = 2048;

// Rejeita hosts locais e IPs literais para evitar requisições a serviços da rede privada.
const isLocalOrIpHost = (host) => (
  host === "localhost"
  || host === "home.arpa"
  || !host.includes(".")
  || host.startsWith("[")
  || host.includes(":")
  || IPV4_LITERAL.test(host)
  || PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix))
);

export const isHostBlocked = (host, extraBlockedHosts = []) => {
  const normalized = normalizeHost(host);
  return [...BLOCKED_HOSTS, ...WILDCARD_DNS_HOSTS, ...extraBlockedHosts].some((entry) => {
    const blocked = normalizeHost(entry);
    return blocked && (normalized === blocked || normalized.endsWith(`.${blocked}`));
  });
};

// Aceita URLs HTTPS sem credenciais embutidas nem destinos locais ou bloqueados.
export const sanitizeHttpsUrl = (value, extraBlockedHosts = []) => {
  try {
    const raw = String(value ?? "").trim();
    if (!raw || raw.length > MAX_URL_LENGTH) return "";

    const url = new URL(raw);
    if (url.protocol !== "https:") return "";
    if (url.username || url.password) return "";

    const host = normalizeHost(url.hostname);
    if (!host || isLocalOrIpHost(host)) return "";
    if (isHostBlocked(host, extraBlockedHosts)) return "";

    return url.href;
  } catch {
    return "";
  }
};

export const getHostname = (value) => {
  try {
    return normalizeHost(new URL(value).hostname);
  } catch {
    return "";
  }
};

// Remove caracteres de controle e formatação bidirecional de textos externos.
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;
const BIDI_AND_INVISIBLE = /[\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;

export const cleanText = (value, maxLength = 120) => {
  const text = String(value ?? "")
    .replace(CONTROL_CHARS, " ")
    .replace(BIDI_AND_INVISIBLE, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
};

const MUSIC_TAG_PATTERN = /(^|[^a-z0-9])(music|rock|pop|jazz|classical|classic|opera|orchestra|electronic|electro|dance|hip.?hop|rap|r.?b|reggae|country|folk|blues|metal|disco|house|techno|trance|ambient|latin|soul|funk|indie|alternative|instrumental|oldies|soundtrack|bossa|samba|sertanejo|forro|pagode|axe|mpb|salsa|bachata|merengue|cumbia|tango|k.?pop|j.?pop)([^a-z0-9]|$)/i;

// A correspondência de temas usa as tags do catálogo; não analisa o áudio.
const RELIGION_TAG_PATTERN = /(relig|christian|cristian|cristao|gospel|catholic|catol|islam|muslim|muculman|quran|koran|bible|biblia|worship|prayer|oracao|church|igreja|sermon|sermao|preach|pregacao|hymn|hino|evangel|spiritual|espiritual|faith|jesus|mosque|mesquita|sacred|sagrado|hindu|buddhist|budista|budismo|judaism|judaic|judeu|torah|ministry|ministerio|devotional|devocional|louvor|adoracao|culto|salmo|missa|pastor)/i;

let cachedServers = null;
let serverDiscoveryPromise = null;

const shuffle = (items) => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
};

// Limita o tamanho das respostas e dos catálogos para controlar o uso de memória.
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024;
const MAX_STATIONS_PER_RESPONSE = 5000;
const MAX_TAGS = 20000;
const MAX_COUNTRIES = 500;
const MAX_STATION_TAGS_LENGTH = 1000;

const readJsonWithLimit = async (response) => {
  const declared = Number(response.headers?.get?.("content-length") ?? 0);
  if (declared > MAX_RESPONSE_BYTES) throw new Error("A resposta da API é grande demais.");

  // Usa o leitor JSON padrão quando a leitura em fluxo não está disponível.
  if (!response.body?.getReader) return response.json();

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_RESPONSE_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Error("A resposta da API é grande demais.");
    }
    text += decoder.decode(value, { stream: true });
  }

  return JSON.parse(text + decoder.decode());
};

const fetchJson = async (url, timeoutMs = 12000) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      referrerPolicy: "no-referrer",
      credentials: "omit",
      signal: controller.signal,
      cache: "no-store"
    });

    if (!response.ok) throw new Error(`A API respondeu com HTTP ${response.status}.`);
    return await readJsonWithLimit(response);
  } finally {
    clearTimeout(timeoutId);
  }
};

const discoverServers = async () => {
  if (cachedServers) return cachedServers;
  if (serverDiscoveryPromise) return serverDiscoveryPromise;

  serverDiscoveryPromise = (async () => {
    for (const bootstrap of shuffle(BOOTSTRAP_SERVERS)) {
      try {
        const mirrors = await fetchJson(`${bootstrap}/json/servers`);
        const discovered = mirrors
          .map((mirror) => mirror?.name)
          .filter((name) => typeof name === "string" && /^[a-z0-9.-]+$/i.test(name) && name.toLowerCase().endsWith(".api.radio-browser.info"))
          .map((name) => `https://${name}`);

        const uniqueServers = [...new Set([...discovered, ...BOOTSTRAP_SERVERS])];
        if (uniqueServers.length) {
          cachedServers = shuffle(uniqueServers);
          return cachedServers;
        }
      } catch {
        // Tenta o próximo espelho quando o servidor atual está indisponível.
      }
    }

    cachedServers = shuffle(BOOTSTRAP_SERVERS);
    return cachedServers;
  })();

  try {
    return await serverDiscoveryPromise;
  } finally {
    serverDiscoveryPromise = null;
  }
};

const requestJson = async (path) => {
  const servers = await discoverServers();
  let lastError = null;

  for (const server of shuffle(servers)) {
    try {
      return await fetchJson(`${server}${path}`);
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(
    lastError?.name === "AbortError"
      ? "A consulta demorou demais. Tente novamente."
      : "Não foi possível conectar ao diretório de rádios. Tente novamente mais tarde."
  );
};

export const normalizeTag = (value) => String(value ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .trim();

export const loadCountries = async () => {
  const countries = await requestJson(
    "/json/countries?hidebroken=true&order=stationcount&reverse=true&limit=100000"
  );

  if (!Array.isArray(countries)) throw new Error("A API retornou uma lista de países inválida.");

  return countries
    .map((country) => ({
      name: String(country?.name ?? "").trim(),
      stationCount: Number(country?.stationcount ?? 0)
    }))
    .filter((country) => country.name && country.name.length <= 80 && country.stationCount > 3)
    .slice(0, MAX_COUNTRIES)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
};

export const loadLanguages = async () => {
  // Carrega nomes e contagens de idiomas publicados no diretório.
  const languages = await requestJson(
    "/json/languages?hidebroken=true&order=stationcount&reverse=true&limit=100000"
  );

  if (!Array.isArray(languages)) throw new Error("A API retornou uma lista de idiomas inválida.");

  const uniqueLanguages = new Map();
  languages.forEach((language) => {
    const name = String(language?.name ?? "").trim();
    const isoCode = String(language?.iso_639 ?? "").trim();
    const stationCount = Number(language?.stationcount ?? 0);
    const key = normalizeTag(name);
    // Inclui idiomas associados a pelo menos quatro estações cadastradas.
    if (name && name.length <= 80 && stationCount >= 4 && !uniqueLanguages.has(key)) {
      uniqueLanguages.set(key, { name, isoCode, stationCount });
    }
  });

  return [...uniqueLanguages.values()]
    .sort((a, b) => b.stationCount - a.stationCount || a.name.localeCompare(b.name, "pt-BR"));
};

export const loadTags = async () => {
  // Carrega o catálogo completo de tags; a interface oferece busca e renderização incremental.
  const tags = await requestJson(
    "/json/tags?hidebroken=true&order=stationcount&reverse=true&limit=100000"
  );

  if (!Array.isArray(tags)) throw new Error("A API retornou uma lista de temas inválida.");

  const uniqueTags = new Map();
  tags.forEach((tag) => {
    const name = String(tag?.name ?? "").trim();
    const stationCount = Number(tag?.stationcount ?? 0);
    const key = normalizeTag(name);
    if (name && name.length <= 80 && stationCount > 0 && !uniqueTags.has(key)) {
      uniqueTags.set(key, { name, stationCount });
    }
  });

  return [...uniqueTags.values()]
    .sort((a, b) => b.stationCount - a.stationCount)
    .slice(0, MAX_TAGS);
};

const getStationTags = (station) => String(station?.tags ?? "")
  .slice(0, MAX_STATION_TAGS_LENGTH)
  .split(",")
  .map(normalizeTag)
  .filter(Boolean);

const matchesSpecialTag = (stationTags, selectedTag) => {
  if (selectedTag === SPECIAL_FILTERS.MUSIC) {
    return stationTags.some((tag) => MUSIC_TAG_PATTERN.test(tag));
  }
  if (selectedTag === SPECIAL_FILTERS.RELIGION) {
    return stationTags.some((tag) => RELIGION_TAG_PATTERN.test(tag));
  }
  if (selectedTag === SPECIAL_FILTERS.NO_TAGS) {
    return stationTags.length === 0;
  }
  return stationTags.includes(normalizeTag(selectedTag));
};

const stationMatchesLanguage = (station, selectedLanguage) => {
  if (!selectedLanguage) return true;
  const languages = String(station?.language ?? "")
    .slice(0, 500)
    .split(",")
    .map(normalizeTag)
    .filter(Boolean);
  return languages.includes(normalizeTag(selectedLanguage));
};

const stationMatchesInclude = (station, includeTags) => {
  if (!includeTags.length) return true;
  const stationTags = getStationTags(station);
  return includeTags.some((tag) => matchesSpecialTag(stationTags, tag));
};

const stationMatchesExclude = (station, excludeTags) => {
  if (!excludeTags.length) return false;
  const stationTags = getStationTags(station);
  return excludeTags.some((tag) => matchesSpecialTag(stationTags, tag));
};

const isSafePlayableStation = (station) => {
  if (!STATION_UUID_PATTERN.test(String(station?.stationuuid ?? ""))) return false;
  if (Number(station.lastcheckok) !== 1) return false;
  if (Number(station.hls) === 1) return false;

  // Aplica a mesma política de URLs utilizada pelo player.
  return Boolean(sanitizeHttpsUrl(station.url_resolved || station.url));
};

const makeSearchPath = ({ countryName, tag = "", language = "", bitrateMin = 0, limit = 180 }) => {
  const params = new URLSearchParams({
    order: "random",
    limit: String(limit),
    hidebroken: "true",
    is_https: "true"
  });

  // A busca por país utiliza o nome exato retornado pelo diretório.
  if (countryName) {
    params.set("country", countryName);
    params.set("countryExact", "true");
  }
  if (tag) {
    params.set("tag", tag);
    params.set("tagExact", "true");
  }
  if (language) {
    params.set("language", language);
    // Os metadados podem conter vários idiomas ou nomes compostos.
    params.set("languageExact", "false");
  }
  if (bitrateMin > 0) params.set("bitrateMin", String(bitrateMin));

  return `/json/stations/search?${params.toString()}`;
};

// Retorna candidatas aprovadas pelos filtros e pela validação de URLs,
// priorizando as que ainda não foram reproduzidas na sessão atual.
export const findStationCandidates = async (countryName = "", excludedIds = [], filters = {}) => {
  const uniqueTags = (values) => [...new Map(
    (values ?? [])
      .map((value) => String(value ?? "").trim())
      .filter(Boolean)
      .map((value) => [normalizeTag(value), value])
  ).values()];

  const includeTags = uniqueTags(filters.includeTags);
  const excludeTags = uniqueTags(filters.excludeTags);
  const selectedLanguage = String(filters.language ?? "").trim();
  const bitrateMin = Math.max(0, Math.floor(Number(filters.bitrateMin) || 0));
  const excluded = new Set(excludedIds);
  let matchingStations = [];
  let lastError = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const paths = [];
    const addBroadSearch = () => paths.push(makeSearchPath({ countryName, language: selectedLanguage, bitrateMin, limit: 450 }));

    if (!includeTags.length) {
      addBroadSearch();
    } else {
      for (const tag of includeTags) {
        if (tag === SPECIAL_FILTERS.MUSIC) {
          paths.push(makeSearchPath({ countryName, tag: "music", language: selectedLanguage, bitrateMin, limit: 180 }));
          addBroadSearch();
        } else if (tag === SPECIAL_FILTERS.NO_TAGS || tag === SPECIAL_FILTERS.RELIGION) {
          // A API não oferece filtro direto para tags vazias; esse caso é verificado localmente.
          addBroadSearch();
        } else {
          paths.push(makeSearchPath({ countryName, tag, language: selectedLanguage, bitrateMin, limit: 180 }));
        }
      }
    }

    const results = await Promise.allSettled([...new Set(paths)].map(requestJson));
    const successfulResults = results
      .filter((result) => result.status === "fulfilled")
      .map((result) => result.value)
      .filter(Array.isArray);

    const failedResult = results.find((result) => result.status === "rejected");
    if (!successfulResults.length && failedResult) {
      lastError = failedResult.reason;
      continue;
    }

    const uniqueStations = new Map();
    successfulResults.forEach((list) => {
      list.slice(0, MAX_STATIONS_PER_RESPONSE).forEach((station) => {
        if (station?.stationuuid) uniqueStations.set(station.stationuuid, station);
      });
    });

    const playable = [...uniqueStations.values()]
      .filter(isSafePlayableStation)
      .filter((station) => stationMatchesInclude(station, includeTags))
      .filter((station) => !stationMatchesExclude(station, excludeTags))
      .filter((station) => stationMatchesLanguage(station, selectedLanguage))
      .filter((station) => bitrateMin <= 0 || Number(station?.bitrate ?? 0) >= bitrateMin);

    if (playable.length) {
      matchingStations = playable;
      const unseen = playable.filter((station) => !excluded.has(station.stationuuid));
      const seen = playable.filter((station) => excluded.has(station.stationuuid));
      return [...shuffle(unseen), ...shuffle(seen)];
    }
  }

  if (lastError && !matchingStations.length) throw lastError;

  const location = countryName ? `em ${countryName}` : "no mundo";
  const detail = includeTags.length || excludeTags.length || selectedLanguage || bitrateMin ? " com esses filtros" : "";
  throw new Error(`Não encontrei uma estação compatível${detail} ${location} agora. Tente outros temas ou remova algum filtro.`);
};

export const findRandomStation = async (countryName = "", excludedIds = [], filters = {}) => {
  const candidates = await findStationCandidates(countryName, excludedIds, filters);
  return candidates[0];
};

export const registerStationClick = async (stationUuid) => {
  if (!STATION_UUID_PATTERN.test(String(stationUuid ?? ""))) return;
  try {
    await requestJson(`/json/url/${encodeURIComponent(stationUuid)}`);
  } catch {
    // A contagem de reproduções é complementar e não deve interromper o player.
  }
};
