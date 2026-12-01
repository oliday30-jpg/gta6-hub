import { CONFIG } from "./config.js";

/* =====================================================================
   Outils
   ===================================================================== */
const $ = (sel, el = document) => el.querySelector(sel);
const app = $("#app");

const echapper = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const urlSure = (u) => {
  try {
    const x = new URL(u);
    return x.protocol === "https:" || x.protocol === "http:" ? x.href : "";
  } catch { return ""; }
};

function quand(iso) {
  const d = new Date(iso);
  const min = Math.round((Date.now() - d) / 60000);
  if (min < 60) return `il y a ${Math.max(min, 1)} min`;
  if (min < 1440) return `il y a ${Math.round(min / 60)} h`;
  if (min < 2880) return "hier";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("visible");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("visible"), 2600);
}

const CONSOLES = {
  ps5: {
    nom: "PS5", touches: ["L1", "R1"], recompenses: "trophées",
    magasin: { nom: "PlayStation Store", url: "https://store.playstation.com/fr-fr/search/grand%20theft%20auto%20vi" },
  },
  xbox: {
    nom: "Xbox", touches: ["LB", "RB"], recompenses: "succès",
    magasin: { nom: "Microsoft Store (Xbox)", url: "https://www.xbox.com/fr-FR/search?q=grand+theft+auto+vi" },
  },
};

/* =====================================================================
   Stockage : "local" (navigateur) ou "supabase" (synchronisé, avec connexion)
   ===================================================================== */
function lireLS(cle, defaut) {
  try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch { return defaut; }
}
const ecrireLS = (cle, v) => localStorage.setItem(cle, JSON.stringify(v));

const stockageLocal = {
  mode: "local",
  async init() {
    if (!localStorage.getItem("gta6.profils")) {
      ecrireLS("gta6.profils", [
        { id: "hugo", prenom: "Hugo", console: "ps5" },
        { id: "moi", prenom: "Moi", console: "xbox" },
      ]);
    }
  },
  async profilActif() {
    const id = localStorage.getItem("gta6.profilActif");
    return lireLS("gta6.profils", []).find((p) => p.id === id) || null;
  },
  async listerProfils() { return lireLS("gta6.profils", []); },
  async choisirProfil(id) { localStorage.setItem("gta6.profilActif", id); },
  async deconnecter() { localStorage.removeItem("gta6.profilActif"); },
  async enregistrerProfil(profil, champs) {
    const liste = lireLS("gta6.profils", []).map((p) => (p.id === profil.id ? { ...p, ...champs } : p));
    ecrireLS("gta6.profils", liste);
    return liste.find((p) => p.id === profil.id);
  },
  async listerVideos() { return lireLS("gta6.videos", []); },
  async ajouterVideo(profil, v) {
    const liste = lireLS("gta6.videos", []);
    liste.unshift({ ...v, id: crypto.randomUUID(), user_id: profil.id, auteur: profil.prenom, vu: false, created_at: new Date().toISOString() });
    ecrireLS("gta6.videos", liste);
  },
  async modifierVideo(id, champs) {
    ecrireLS("gta6.videos", lireLS("gta6.videos", []).map((v) => (v.id === id ? { ...v, ...champs } : v)));
  },
  async supprimerVideo(id) {
    ecrireLS("gta6.videos", lireLS("gta6.videos", []).filter((v) => v.id !== id));
  },
  async codesDebloques(profil) { return lireLS(`gta6.codes.${profil.id}`, []); },
  async enregistrerCodes(profil, liste) { ecrireLS(`gta6.codes.${profil.id}`, liste); },
};

const stockageSupabase = {
  mode: "supabase",
  sb: null,
  async init() {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    this.sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: { persistSession: true } });
  },
  async utilisateur() {
    const { data } = await this.sb.auth.getSession();
    return data.session?.user || null;
  },
  async profilActif() {
    const u = await this.utilisateur();
    if (!u) return null;
    const m = u.user_metadata || {};
    return { id: u.id, email: u.email, prenom: m.prenom || "", console: m.console || "" };
  },
  async connecter(email, motDePasse) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password: motDePasse });
    if (error) throw new Error(error.message === "Invalid login credentials" ? "E-mail ou mot de passe incorrect." : error.message);
  },
  async deconnecter() { await this.sb.auth.signOut(); },
  async enregistrerProfil(profil, champs) {
    const { data, error } = await this.sb.auth.updateUser({ data: champs });
    if (error) throw error;
    return { ...profil, ...champs, id: data.user.id };
  },
  async listerVideos() {
    const { data, error } = await this.sb.from("videos").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
  async ajouterVideo(profil, v) {
    const { error } = await this.sb.from("videos").insert({ ...v, auteur: profil.prenom });
    if (error) throw error;
  },
  async modifierVideo(id, champs) {
    const { error } = await this.sb.from("videos").update(champs).eq("id", id);
    if (error) throw error;
  },
  async supprimerVideo(id) {
    const { error } = await this.sb.from("videos").delete().eq("id", id);
    if (error) throw error;
  },
  async codesDebloques() {
    const u = await this.utilisateur();
    return u?.user_metadata?.codes_ok || [];
  },
  async enregistrerCodes(_profil, liste) {
    await this.sb.auth.updateUser({ data: { codes_ok: liste } });
  },
};

const stockage = CONFIG.supabaseUrl && CONFIG.supabaseAnonKey ? stockageSupabase : stockageLocal;

/* =====================================================================
   État global
   ===================================================================== */
const etat = {
  profil: null,
  codes: null,
  actus: null,
  videos: [],
  codesOk: new Set(),
  filtres: { actus: "tout", codes: "tout", recherche: "", videos: "miennes" },
};

async function chargerJSON(chemin) {
  const r = await fetch(`${chemin}?v=${Date.now()}`);
  if (!r.ok) throw new Error(`${chemin} : ${r.status}`);
  return r.json();
}

async function rechargerVideos() {
  try {
    etat.videos = await stockage.listerVideos();
  } catch (e) {
    console.error(e);
    toast("Impossible de charger les vidéos");
  }
}

/* =====================================================================
   Vidéos : reconnaissance des liens et lecteurs intégrés
   ===================================================================== */
function analyserLien(url) {
  let u;
  try { u = new URL(url); } catch { return { plateforme: "lien" }; }
  const h = u.hostname.replace(/^www\.|^m\./, "");
  if (h === "youtu.be") return { plateforme: "youtube", id: u.pathname.slice(1).split("/")[0] };
  if (h.endsWith("youtube.com")) {
    const id = u.searchParams.get("v") || (u.pathname.match(/\/(shorts|embed|live)\/([\w-]{6,})/) || [])[2];
    if (id) return { plateforme: "youtube", id, vertical: u.pathname.startsWith("/shorts") };
  }
  if (h.endsWith("instagram.com")) {
    const m = u.pathname.match(/\/(p|reel|reels|tv)\/([\w-]+)/);
    if (m) return { plateforme: "instagram", id: m[2], vertical: true };
  }
  if (h.endsWith("tiktok.com")) {
    const m = u.pathname.match(/\/video\/(\d+)/);
    return m ? { plateforme: "tiktok", id: m[1], vertical: true } : { plateforme: "tiktok" };
  }
  return { plateforme: "lien" };
}

function lecteurHTML(url) {
  const a = analyserLien(url);
  const id = encodeURIComponent(a.id || "");
  if (a.plateforme === "youtube" && a.id)
    return `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1" style="aspect-ratio:${a.vertical ? "9/16" : "16/9"}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  if (a.plateforme === "instagram" && a.id)
    return `<iframe src="https://www.instagram.com/p/${id}/embed/" style="height:min(78vh,760px)" allowfullscreen></iframe>`;
  if (a.plateforme === "tiktok" && a.id)
    return `<iframe src="https://www.tiktok.com/embed/v2/${id}" style="height:min(78vh,760px)" allowfullscreen></iframe>`;
  return `<div class="secours"><p>Cette vidéo ne peut pas s'afficher ici.</p><a class="primaire" href="${echapper(urlSure(url))}" target="_blank" rel="noopener">Ouvrir la vidéo ↗</a></div>`;
}

function ouvrirLecteur(url) {
  $("#lecteur-contenu").innerHTML =
    lecteurHTML(url) +
    `<p style="text-align:center;margin:.5rem 0 .8rem"><a href="${echapper(urlSure(url))}" target="_blank" rel="noopener">Ouvrir dans l'app ↗</a></p>`;
  $("#dlg-lecteur").showModal();
}
$("#btn-fermer-lecteur").addEventListener("click", () => $("#dlg-lecteur").close());
$("#dlg-lecteur").addEventListener("close", () => ($("#lecteur-contenu").innerHTML = ""));

const NOMS_PLATEFORMES = { youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok", lien: "Lien" };

function carteVideo(v, { perso = false } = {}) {
  const a = analyserLien(v.url);
  const fond = vignetteValide(v.vignette)
    ? `style="background-image:url('${v.vignette}')"`
    : a.plateforme === "youtube" && a.id ? `style="background-image:url('https://i.ytimg.com/vi/${encodeURIComponent(a.id)}/hqdefault.jpg')"` : "";
  const avecImage = fond ? "avec-image" : "";
  const meta = [];
  if (v.chaine) meta.push(echapper(v.chaine));
  if (v.auteur && perso === false && v.user_id !== etat.profil.id) meta.push(`partagé par ${echapper(v.auteur)}`);
  meta.push(quand(v.date || v.created_at));
  const outils = perso
    ? `<div class="outils">
         <button data-action="vu" data-id="${echapper(v.id)}">${v.vu ? "✓ Vue" : "Marquer vue"}</button>
         <button data-action="partage" data-id="${echapper(v.id)}">${v.partage ? "★ Partagée" : "Partager"}</button>
         <button data-action="modifier" data-id="${echapper(v.id)}">✏️ Modifier</button>
         <button data-action="supprimer" data-id="${echapper(v.id)}">Supprimer</button>
       </div>`
    : "";
  return `<article class="carte video">
    <button class="vignette ${avecImage || a.plateforme} ${a.vertical && !avecImage ? "vertical" : ""}" ${fond} data-lire="${echapper(v.url)}" aria-label="Lire">
      <span class="puce plateforme">${NOMS_PLATEFORMES[a.plateforme]}</span><span class="lire">▶</span>
    </button>
    <div class="corps">
      <div class="titre">${echapper(v.titre || "Vidéo " + NOMS_PLATEFORMES[a.plateforme])}</div>
      ${v.note ? `<div class="resume">${echapper(v.note)}</div>` : ""}
      <div class="meta">${meta.join(" · ")}</div>
      ${outils}
    </div>
  </article>`;
}

/* =====================================================================
   Ajout d'une vidéo (bouton +, ou lien partagé via ?ajouter=… depuis le Raccourci iPhone)
   ===================================================================== */
const dlgAjout = $("#dlg-ajout");
const formAjout = $("#form-ajout");

// Titre automatique via les services officiels oEmbed (YouTube, TikTok).
// Instagram n'a pas de service ouvert : le titre reste à saisir (facultatif).
const OEMBED = {
  youtube: (u) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u)}`,
  tiktok: (u) => `https://www.tiktok.com/oembed?url=${encodeURIComponent(u)}`,
};

// Retire les hashtags (#gta6, #GTAVI…) et nettoie la ponctuation/espaces laissés derrière.
const sansHashtags = (s) =>
  s.replace(/[#＃][\p{L}\p{N}_]+/gu, " ").replace(/\s+([,.])/g, "$1").replace(/\s+/g, " ").replace(/^[\s,.;:·-]+|[\s,;:·-]+$/g, "").trim();

async function chercherTitre(url) {
  const { plateforme } = analyserLien(url);
  if (!OEMBED[plateforme]) return "";
  try {
    const r = await fetch(OEMBED[plateforme](url));
    if (!r.ok) return "";
    const d = await r.json();
    let titre = sansHashtags(d.title || "");
    if (d.author_name) titre = titre ? `${titre} · ${d.author_name}` : d.author_name;
    return titre.length > 120 ? titre.slice(0, 119).trimEnd() + "…" : titre;
  } catch {
    return "";
  }
}

let titreAuto = "";
async function remplirTitre() {
  const url = urlSure(formAjout.url.value.trim());
  const champ = formAjout.titre;
  if (!url || (champ.value && champ.value !== titreAuto)) return; // ne pas écraser un titre tapé à la main
  const avant = champ.placeholder;
  if (OEMBED[analyserLien(url).plateforme]) champ.placeholder = "Recherche du titre…";
  const titre = await chercherTitre(url);
  champ.placeholder = avant;
  if (titre && (!champ.value || champ.value === titreAuto) && formAjout.url.value.trim() === url) {
    champ.value = titreAuto = titre;
  }
}
formAjout.url.addEventListener("input", () => { clearTimeout(remplirTitre.t); remplirTitre.t = setTimeout(remplirTitre, 400); });

// Lecture du texte d'une capture d'écran (OCR), entièrement sur l'appareil, avec Tesseract.js.
let tesseractPret = null;
function chargerTesseract() {
  return (tesseractPret ??= new Promise((ok, ko) => {
    if (window.Tesseract) return ok(window.Tesseract);
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
    s.onload = () => ok(window.Tesseract);
    s.onerror = () => { tesseractPret = null; ko(new Error("Lecteur de texte indisponible")); };
    document.head.append(s);
  }));
}

// Lignes de l'interface Instagram à ignorer (boutons, compteurs, heures…)
const BRUIT_OCR = /^(\d[\d\s,.]*\s?(k|m|j'aime|likes?|commentaires?|vues?)?|j'aime|aimé par|voir (la )?traduction|voir plus|il y a .*|suivre|suivi\(e\)|répondre|audio original.*|son original.*|\d{1,2}:\d{2}.*|ajouter un commentaire.*|envoyer|partager|enregistrer|reels?)$/i;

// Propose chaque bloc de texte, puis chaque ligne séparément si le bloc en contient plusieurs.
function blocsOCR(texte) {
  const propre = (s) => sansHashtags(s.replace(/\s*(\.{3}|…)\s*plus$/i, ""));
  const garder = (l) => l.length >= 3 && /\p{L}{2}/u.test(l) && !BRUIT_OCR.test(l);
  const sortie = [];
  for (const bloc of texte.split(/\n\s*\n/)) {
    const lignes = bloc.split("\n").map((l) => l.trim()).filter(garder);
    sortie.push(propre(lignes.join(" ")));
    if (lignes.length > 1) sortie.push(...lignes.map(propre));
  }
  return sortie.filter((b) => b.length >= 4);
}

// Image de la vidéo : la capture d'écran, recadrée en 4:3 autour du centre et compressée (~50 Ko).
async function reduireImage(fichier, largeur = 600) {
  const bmp = await createImageBitmap(fichier);
  const ratio = 4 / 3;
  let sw = bmp.width, sh = sw / ratio;
  if (sh > bmp.height) { sh = bmp.height; sw = sh * ratio; }
  const sx = (bmp.width - sw) / 2;
  const sy = Math.min(Math.max(bmp.height * 0.42 - sh / 2, 0), bmp.height - sh);
  const c = document.createElement("canvas");
  c.width = largeur;
  c.height = Math.round(largeur / ratio);
  c.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  bmp.close?.();
  return c.toDataURL("image/jpeg", 0.72);
}
// Garde uniquement les pixels presque blancs (en noir sur fond blanc) pour aider la lecture.
async function texteBlancSeul(fichier) {
  const bmp = await createImageBitmap(fichier);
  const echelle = Math.min(1, 1400 / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * echelle);
  c.height = Math.round(bmp.height * echelle);
  const x = c.getContext("2d");
  x.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const img = x.getImageData(0, 0, c.width, c.height);
  const p = img.data;
  for (let i = 0; i < p.length; i += 4) {
    const min = Math.min(p[i], p[i + 1], p[i + 2]);
    const v = min > 200 ? 0 : 255; // blanc/presque blanc -> noir, le reste -> blanc
    p[i] = p[i + 1] = p[i + 2] = v;
  }
  x.putImageData(img, 0, 0);
  return c;
}

const vignetteValide = (v) => typeof v === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);

let vignetteEnAttente = null;
const apercu = $("#apercu-vignette");
const zoneOCR = $("#ocr-lignes");
const fichierOCR = $("#fichier-ocr");
$("#btn-ocr").addEventListener("click", () => fichierOCR.click());

fichierOCR.addEventListener("change", async () => {
  const image = fichierOCR.files[0];
  fichierOCR.value = "";
  if (!image) return;
  try {
    vignetteEnAttente = await reduireImage(image);
    imageRetiree = false;
    montrerApercu(vignetteEnAttente);
  } catch (e) {
    console.error(e);
  }
  zoneOCR.innerHTML = `<span class="mode-local">Lecture de la capture… (la première fois peut prendre une dizaine de secondes)</span>`;
  try {
    const T = await chargerTesseract();
    const worker = await T.createWorker("fra");
    // 1re lecture : l'image telle quelle (texte sombre sur fond clair, mode sombre simple)
    const { data } = await worker.recognize(image);
    // 2e lecture : seul le texte blanc est gardé (légendes posées sur la vidéo des Reels)
    const { data: data2 } = await worker.recognize(await texteBlancSeul(image));
    await worker.terminate();
    const blocs = [...new Set([...blocsOCR(data.text), ...blocsOCR(data2.text)])].slice(0, 12);
    zoneOCR.innerHTML = blocs.length
      ? `<span class="mode-local">Touchez le texte à mettre dans le titre :</span>` +
        blocs.map((b) => `<button type="button" data-bloc="${echapper(b)}">${echapper(b)}</button>`).join("")
      : `<span class="mode-local">Aucun texte lisible trouvé sur cette image.</span>`;
  } catch (e) {
    console.error(e);
    zoneOCR.innerHTML = `<span class="mode-local">Impossible de lire l'image (${echapper(e.message || "erreur")}).</span>`;
  }
});

zoneOCR.addEventListener("click", (e) => {
  const b = e.target.closest("[data-bloc]");
  if (!b) return;
  const champ = formAjout.titre;
  const actuel = champ.value === titreAuto ? "" : champ.value.trim();
  let titre = actuel ? `${actuel} ${b.dataset.bloc}` : b.dataset.bloc;
  if (titre.length > 120) titre = titre.slice(0, 119).trimEnd() + "…";
  champ.value = titre;
  titreAuto = "";
  b.classList.add("choisi");
});

// Fenêtre « vidéo » : ajout (video = null) ou modification d'une vidéo existante.
let videoEnEdition = null;
let imageRetiree = false;
const btnRetirerImage = $("#btn-retirer-image");

function montrerApercu(src) {
  apercu.hidden = !src;
  btnRetirerImage.hidden = !src;
  if (src) apercu.src = src;
  else apercu.removeAttribute("src");
}

btnRetirerImage.addEventListener("click", () => {
  vignetteEnAttente = null;
  imageRetiree = true;
  montrerApercu(null);
});

function ouvrirAjout(url = "", video = null) {
  formAjout.reset();
  zoneOCR.innerHTML = "";
  vignetteEnAttente = null;
  imageRetiree = false;
  titreAuto = "";
  videoEnEdition = video;
  montrerApercu(video && vignetteValide(video.vignette) ? video.vignette : null);
  $("#titre-dlg-ajout").textContent = video ? "Modifier la vidéo" : "Enregistrer une vidéo";
  formAjout.url.readOnly = !!video;
  $("#btn-coller").hidden = !!video;
  formAjout.url.value = video ? video.url : url;
  if (video) {
    formAjout.titre.value = video.titre || "";
    formAjout.note.value = video.note || "";
    formAjout.partage.checked = !!video.partage;
  }
  $("#lbl-partage").textContent = "Partager aussi avec l'autre profil";
  dlgAjout.showModal();
  if (video) return;
  if (url) remplirTitre();
  else formAjout.url.focus();
}

$("#btn-ajouter").addEventListener("click", () => ouvrirAjout());
$("#btn-coller").addEventListener("click", async () => {
  try {
    const t = (await navigator.clipboard.readText()).trim();
    const m = t.match(/https?:\/\/\S+/);
    if (m) { formAjout.url.value = m[0]; remplirTitre(); }
    else toast("Pas de lien dans le presse-papiers");
  } catch {
    toast("Collez le lien à la main (appui long › Coller)");
  }
});

dlgAjout.addEventListener("close", async () => {
  if (dlgAjout.returnValue !== "ok") return;
  const url = urlSure(formAjout.url.value.trim());
  if (!url) return toast("Lien invalide");

  if (videoEnEdition) {
    const champs = {
      titre: formAjout.titre.value.trim(),
      note: formAjout.note.value.trim(),
      partage: formAjout.partage.checked,
    };
    if (vignetteEnAttente) champs.vignette = vignetteEnAttente;
    else if (imageRetiree) champs.vignette = null;
    try {
      await stockage.modifierVideo(videoEnEdition.id, champs);
      await rechargerVideos();
      afficher();
      toast("Vidéo modifiée ✓");
    } catch (e) {
      console.error(e);
      toast("Échec de la modification");
    }
    return;
  }

  if (etat.videos.some((v) => v.url === url && v.user_id === etat.profil.id)) return toast("Déjà dans votre vidéothèque");
  try {
    await stockage.ajouterVideo(etat.profil, {
      url,
      plateforme: analyserLien(url).plateforme,
      titre: formAjout.titre.value.trim(),
      note: formAjout.note.value.trim(),
      partage: formAjout.partage.checked,
      ...(vignetteEnAttente ? { vignette: vignetteEnAttente } : {}),
    });
    await rechargerVideos();
    toast("Vidéo enregistrée ✓");
    if (location.hash.startsWith("#/videos") || location.hash.startsWith("#/accueil") || !location.hash) afficher();
  } catch (e) {
    console.error(e);
    toast("Échec de l'enregistrement");
  }
});

app.addEventListener("click", async (e) => {
  const lire = e.target.closest("[data-lire]");
  if (lire) return ouvrirLecteur(lire.dataset.lire);
  if (e.target.closest("[data-ajouter]")) return ouvrirAjout();

  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const { action, id } = btn.dataset;
  const v = etat.videos.find((x) => x.id === id);
  try {
    if (action === "vu" && v) await stockage.modifierVideo(id, { vu: !v.vu });
    if (action === "partage" && v) await stockage.modifierVideo(id, { partage: !v.partage });
    if (action === "supprimer" && v) {
      if (btn.dataset.confirme !== "1") {
        btn.dataset.confirme = "1";
        btn.textContent = "Confirmer ?";
        return;
      }
      await stockage.supprimerVideo(id);
    }
    if (action === "code") return basculerCode(btn.dataset.nom);
    if (action === "modifier" && v) return ouvrirAjout("", v);
    await rechargerVideos();
    afficher();
  } catch (err) {
    console.error(err);
    toast("Action impossible");
  }
});

/* =====================================================================
   Pages
   ===================================================================== */
function carteArticle(a) {
  return `<a class="carte" href="${echapper(urlSure(a.url))}" target="_blank" rel="noopener">
    <div class="meta"><span>${echapper(a.source)}</span><span>${quand(a.date)}</span></div>
    <div class="titre">${echapper(a.titre)}</div>
    ${a.resume ? `<div class="resume">${echapper(a.resume)}</div>` : ""}
  </a>`;
}

const articles = (type) => (etat.actus?.articles || []).filter((a) => type === "tout" || a.type === type);
const mesVideos = () => etat.videos.filter((v) => v.user_id === etat.profil.id);
const videosPartagees = () => etat.videos.filter((v) => v.partage && v.user_id !== etat.profil.id);

function pageAccueil() {
  const c = CONSOLES[etat.profil.console];
  const nbCodes = etat.codes?.codes.length || 0;
  const trouvailles = videosPartagees().slice(0, 3);
  return `
    <section class="bandeau">
      <h1>Salut ${echapper(etat.profil.prenom)} 👋</h1>
      <p>Tout GTA 6 en français, réglé pour ta ${c.nom}. Actus mises à jour chaque nuit.</p>
    </section>
    <div class="raccourcis">
      <a class="raccourci" href="#/codes"><b>${nbCodes}</b><span>codes de triche · ${etat.codesOk.size} débloqués</span></a>
      <a class="raccourci" href="#/guides"><b>${articles("guide").length}</b><span>guides et astuces</span></a>
      <a class="raccourci" href="#/videos"><b>${mesVideos().length}</b><span>vidéos sauvegardées</span></a>
      <a class="raccourci" href="#/bonsplans"><b>€</b><span>bons plans ${c.nom}</span></a>
    </div>
    ${trouvailles.length ? `
    <section class="section">
      <div class="section-titre"><h2>Nouvelles trouvailles partagées</h2><a href="#/videos">Tout voir →</a></div>
      <div class="grille">${trouvailles.map((v) => carteVideo(v)).join("")}</div>
    </section>` : ""}
    <section class="section">
      <div class="section-titre"><h2>Dernières actus</h2><a href="#/actus">Tout voir →</a></div>
      <div class="grille">${articles("actu").slice(0, 6).map(carteArticle).join("") || `<p class="vide">Aucune actu pour l'instant.</p>`}</div>
    </section>
    <section class="section">
      <div class="section-titre"><h2>Derniers guides</h2><a href="#/guides">Tout voir →</a></div>
      <div class="grille">${articles("guide").slice(0, 3).map(carteArticle).join("") || `<p class="vide">Aucun guide pour l'instant.</p>`}</div>
    </section>
    ${piedPage()}`;
}

function pageArticles(type, titre, intro) {
  const q = etat.filtres.recherche.toLowerCase();
  const liste = articles(type).filter((a) => !q || `${a.titre} ${a.resume} ${a.source}`.toLowerCase().includes(q));
  return `
    <h1>${titre}</h1>
    <p class="sous-titre">${intro}</p>
    <div class="filtres"><input type="search" id="recherche" placeholder="Rechercher…" value="${echapper(etat.filtres.recherche)}"></div>
    <div class="grille">${liste.map(carteArticle).join("") || `<p class="vide">Rien trouvé.</p>`}</div>
    ${piedPage()}`;
}

const CATEGORIES_CODES = { tout: "Tous", joueur: "Joueur", combat: "Combat", vehicule: "Véhicules", environnement: "Environnement", filtre: "Filtres", debloques: "Mes débloqués" };
const CLASSE_FIAB = { "2 sources": "ok", "1 source": "moyen", "à confirmer": "doute" };

function pageCodes() {
  const d = etat.codes;
  const c = CONSOLES[etat.profil.console];
  const t = (x) => `<span class="touche ${etat.profil.console}">${x}</span>`;
  const f = etat.filtres.codes;
  const q = etat.filtres.recherche.toLowerCase();
  const liste = d.codes.filter((x) =>
    (f === "tout" || x.cat === f || (f === "debloques" && etat.codesOk.has(x.nom))) &&
    (!q || `${x.nom} ${x.effet} ${x.deblocage}`.toLowerCase().includes(q)));

  return `
    <h1>Codes de triche <span class="puce ${etat.profil.console}">${c.nom}</span></h1>
    <p class="sous-titre">Les ${d.codes.length} codes de GTA 6, avec la façon de les débloquer. Les séquences sont les mêmes sur PS5 et Xbox.</p>

    <div class="saisie">
      <div>
        <h2>Comment entrer un code sur ${c.nom}</h2>
        <ol>
          <li>Sauvegardez d'abord la partie : les codes bloquent la sauvegarde et les ${c.recompenses}.</li>
          <li>Sortez le téléphone : croix directionnelle ${t("↑")}.</li>
          <li>Maintenez ${t(c.touches[0])} et ${t(c.touches[1])} pendant toute la saisie.</li>
          <li>Tapez la séquence avec la <b>croix directionnelle</b> (pas le stick).</li>
        </ol>
      </div>
      <div>
        <h2>À savoir</h2>
        <ol>
          <li>Rien n'est disponible avant la fin de l'histoire.</li>
          <li>Chaque code se débloque par une action : voir le menu <b>Progression › Codes</b>.</li>
          <li>Pour retrouver vos ${c.recompenses} : relancez le jeu et rechargez une sauvegarde propre.</li>
        </ol>
      </div>
    </div>

    <details class="regles">
      <summary>Toutes les règles et pièges à éviter</summary>
      <ul>${d.regles.map((r) => `<li>${echapper(r)}</li>`).join("")}</ul>
      <p class="mode-local">Fiabilité : ${Object.entries(d.fiabilite).map(([k, v]) => `<span class="puce ${CLASSE_FIAB[k]}">${k}</span> ${echapper(v)}`).join(" ")}<br>
      Sources : ${d.sources.map((s) => `<a href="${echapper(s.url)}" target="_blank" rel="noopener">${echapper(s.nom)}</a>`).join(", ")}. Mise à jour : ${new Date(d.maj).toLocaleDateString("fr-FR")}.</p>
    </details>

    <div class="filtres">
      ${Object.entries(CATEGORIES_CODES).map(([k, v]) => `<button data-filtre-code="${k}" class="${f === k ? "actif" : ""}">${v}</button>`).join("")}
      <input type="search" id="recherche" placeholder="Rechercher un code…" value="${echapper(etat.filtres.recherche)}">
      <span class="progression">${etat.codesOk.size} / ${d.codes.length} débloqués</span>
    </div>

    <div class="grille">
      ${liste.map((x) => {
        const ok = etat.codesOk.has(x.nom);
        return `<article class="carte code ${ok ? "debloque" : ""}">
          <div class="entete-code"><span class="nom">${echapper(x.nom)}</span><span class="puce ${CLASSE_FIAB[x.fiab]}">${echapper(x.fiab)}</span></div>
          <div class="resume">${echapper(x.effet)}</div>
          <div class="seq" aria-label="Séquence">${x.seq.split(" ").map((s) => `<span>${echapper(s)}</span>`).join("")}</div>
          <div class="deblocage"><b>Déblocage :</b> ${echapper(x.deblocage)}</div>
          ${x.note ? `<div class="note">⚠ ${echapper(x.note)}</div>` : ""}
          <div class="pied"><button class="bascule" data-action="code" data-nom="${echapper(x.nom)}">${ok ? "✓ Débloqué" : "Marquer débloqué"}</button></div>
        </article>`;
      }).join("") || `<p class="vide">Aucun code ne correspond.</p>`}
    </div>
    ${piedPage()}`;
}

async function basculerCode(nom) {
  etat.codesOk.has(nom) ? etat.codesOk.delete(nom) : etat.codesOk.add(nom);
  afficher();
  try { await stockage.enregistrerCodes(etat.profil, [...etat.codesOk]); }
  catch { toast("Non enregistré"); }
}

function pageVideos() {
  const f = etat.filtres.videos;
  const officielles = (etat.actus?.videos || []).map((v) => ({ ...v, user_id: null }));
  const onglets = { miennes: `Ma vidéothèque (${mesVideos().length})`, partagees: `Trouvailles partagées (${videosPartagees().length})`, officielles: `Officielles (${officielles.length})` };
  let contenu;
  if (f === "miennes") {
    contenu = mesVideos().length
      ? mesVideos().map((v) => carteVideo(v, { perso: true })).join("")
      : `<div class="vide">Aucune vidéo pour l'instant.<br>Touchez <b>＋ Ajouter une vidéo</b> pour coller un lien Instagram, TikTok ou YouTube, ou utilisez le Raccourci iPhone « GTA6 » depuis le bouton Partager.</div>`;
  } else if (f === "partagees") {
    contenu = videosPartagees().map((v) => carteVideo(v)).join("") || `<p class="vide">Personne n'a encore partagé de vidéo avec vous.</p>`;
  } else {
    contenu = officielles.map((v) => carteVideo(v)).join("") || `<p class="vide">Aucune vidéo.</p>`;
  }
  return `
    <h1>Vidéos</h1>
    <p class="sous-titre">Vos vidéos sauvegardées, celles que l'autre vous a partagées, et les vidéos officielles.</p>
    <button class="primaire bouton-ajout" data-ajouter>＋ Ajouter une vidéo</button>
    <div class="filtres">${Object.entries(onglets).map(([k, v]) => `<button data-filtre-video="${k}" class="${f === k ? "actif" : ""}">${v}</button>`).join("")}</div>
    <div class="grille">${contenu}</div>
    ${piedPage()}`;
}

function pageBonsPlans() {
  const c = CONSOLES[etat.profil.console];
  const autre = CONSOLES[etat.profil.console === "ps5" ? "xbox" : "ps5"];
  const liens = [
    { titre: c.magasin.nom, texte: `GTA VI et ses éditions sur le store officiel ${c.nom}`, url: c.magasin.url },
    { titre: "Dealabs", texte: "Promos repérées et votées par la communauté", url: "https://www.dealabs.com/search?q=gta+6" },
    { titre: "Idealo", texte: "Comparateur de prix des versions boîte", url: `https://www.idealo.fr/prechcat.html?q=${encodeURIComponent("GTA 6 " + c.nom)}` },
    { titre: "Rockstar Games", texte: "Annonces officielles, mises à jour, bonus", url: "https://www.rockstargames.com/fr/VI" },
  ];
  return `
    <h1>Bons plans <span class="puce ${etat.profil.console}">${c.nom}</span></h1>
    <p class="sous-titre">Où acheter moins cher et les promos repérées dans la presse.</p>
    <div class="magasins">${liens.map((l) => `<a class="carte magasin" href="${l.url}" target="_blank" rel="noopener"><b>${l.titre} ↗</b><span class="resume">${l.texte}</span></a>`).join("")}</div>
    <section class="section">
      <h2>Promos repérées</h2>
      <div class="grille">${articles("bonplan").map(carteArticle).join("") || `<p class="vide">Aucune promo repérée en ce moment.</p>`}</div>
    </section>
    <section class="section">
      <h2>Conseils</h2>
      <ul class="astuces">
        <li>La version boîte est souvent moins chère que la version ${c.magasin.nom}, et elle se revend.</li>
        <li>Achetez la version <b>${c.nom}</b> : une version ${autre.nom} ne fonctionnera pas sur votre console.</li>
        <li>Les grosses promos tombent souvent au Black Friday, à Noël et pendant les soldes des stores.</li>
        <li>Le code « 250 000 $ » n'aide pas : l'argent n'est pas conservé car la sauvegarde est bloquée.</li>
      </ul>
    </section>
    ${piedPage()}`;
}

function pageCarte() {
  return `
    <h1>Carte interactive</h1>
    <p class="sous-titre">Tous les lieux de GTA 6 : véhicules, braquages, planques, collectibles, missions… Le site s'affiche en français automatiquement.</p>
    <a class="carte magasin carte-gtamap" href="https://gta6map.io/fr" target="_blank" rel="noopener">
      <b>Ouvrir la carte gta6map.io ↗</b>
      <span class="resume">S'ouvre dans un nouvel onglet. Cochez « Trouvé » sur chaque lieu pour suivre votre progression.</span>
    </a>
    <section class="section">
      <h2>Astuces</h2>
      <ul class="astuces">
        <li>Le bouton <b>Menu</b> de la carte permet d'afficher ou masquer chaque catégorie (« Tout masquer » puis cochez seulement ce que vous cherchez).</li>
        <li>Le bouton <b>Se connecter</b> de la carte (compte gratuit) garde vos lieux « Trouvé » sur tous vos appareils.</li>
        <li>Pour retrouver la carte d'un toucher : dans Safari, <b>Partager › Sur l'écran d'accueil</b> depuis gta6map.io.</li>
        <li>Pas de publicité : installez un bloqueur pour Safari (ex. AdGuard ou 1Blocker sur l'App Store), puis activez-le dans <b>Réglages › Apps › Safari › Extensions</b>.</li>
      </ul>
    </section>
    ${piedPage()}`;
}

function piedPage() {
  const maj = etat.actus?.maj ? `Actus mises à jour ${quand(etat.actus.maj)}.` : "";
  return `<p class="pied-page">${maj} Contenus en français issus de la presse jeu vidéo ; chaque article renvoie à sa source.</p>`;
}

/* =====================================================================
   Profils et connexion
   ===================================================================== */
async function ecranProfils() {
  $(".entete").hidden = true;
  if (stockage.mode === "local") {
    const profils = await stockage.listerProfils();
    app.innerHTML = `<section class="ecran-profils">
      <div class="logo">GTA<span>6</span> <small>Hub</small></div>
      <h1>Qui joue ?</h1>
      <div class="choix-profils">${profils.map((p) => `
        <button class="choix-profil" data-profil="${p.id}">
          <span class="avatar ${p.console}">${echapper(p.prenom[0] || "?")}</span>
          ${echapper(p.prenom)} <span class="puce ${p.console}">${CONSOLES[p.console].nom}</span>
        </button>`).join("")}
      </div>
      <p class="mode-local">Mode test : les données restent sur cet appareil.</p>
    </section>`;
    app.querySelectorAll("[data-profil]").forEach((b) =>
      b.addEventListener("click", async () => {
        await stockage.choisirProfil(b.dataset.profil);
        demarrer();
      }));
    return;
  }

  app.innerHTML = `<section class="ecran-profils">
    <div class="logo">GTA<span>6</span> <small>Hub</small></div>
    <form class="boite" id="form-connexion">
      <h2>Connexion</h2>
      <label>E-mail <input name="email" type="email" autocomplete="username" required></label>
      <label>Mot de passe <input name="mdp" type="password" autocomplete="current-password" required></label>
      <p class="erreur" id="erreur"></p>
      <button class="primaire">Se connecter</button>
    </form>
  </section>`;
  $("#form-connexion").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await stockage.connecter(f.email.value.trim(), f.mdp.value);
      demarrer();
    } catch (err) {
      $("#erreur").textContent = err.message;
    }
  });
}

function ecranReglageProfil(premiereFois) {
  $(".entete").hidden = !premiereFois ? false : true;
  const p = etat.profil;
  app.innerHTML = `<section class="ecran-profils">
    <form class="boite" id="form-profil">
      <h2>${premiereFois ? "Bienvenue ! Dernière étape" : "Mon profil"}</h2>
      <label>Prénom <input name="prenom" required maxlength="30" value="${echapper(p.prenom)}"></label>
      <div><b style="font-size:.9rem">Console</b>
        <div class="consoles">
          <label><input type="radio" name="console" value="ps5" ${p.console === "ps5" ? "checked" : ""} required> PS5</label>
          <label><input type="radio" name="console" value="xbox" ${p.console === "xbox" ? "checked" : ""}> Xbox</label>
        </div>
      </div>
      <p class="erreur" id="erreur"></p>
      <button class="primaire">Enregistrer</button>
    </form>
  </section>`;
  $("#form-profil").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      etat.profil = await stockage.enregistrerProfil(p, { prenom: e.target.prenom.value.trim(), console: e.target.console.value });
      location.hash = "#/accueil";
      demarrer();
    } catch (err) {
      $("#erreur").textContent = err.message || "Erreur";
    }
  });
}

$("#btn-profil").addEventListener("click", (e) => {
  e.stopPropagation();
  const ancien = $(".menu-profil");
  if (ancien) return ancien.remove();
  const menu = document.createElement("div");
  menu.className = "menu-profil";
  menu.innerHTML = `
    <div class="info">${echapper(etat.profil.prenom)} · ${CONSOLES[etat.profil.console].nom}${etat.profil.email ? `<br>${echapper(etat.profil.email)}` : ""}</div>
    <button data-m="profil">Modifier mon profil</button>
    <button data-m="sortir">${stockage.mode === "local" ? "Changer de profil" : "Se déconnecter"}</button>`;
  document.body.append(menu);
  menu.addEventListener("click", async (ev) => {
    const m = ev.target.dataset.m;
    menu.remove();
    if (m === "profil") ecranReglageProfil(false);
    if (m === "sortir") { await stockage.deconnecter(); etat.profil = null; demarrer(); }
  });
});
document.addEventListener("click", () => $(".menu-profil")?.remove());

/* =====================================================================
   Routage
   ===================================================================== */
const ROUTES = {
  accueil: pageAccueil,
  actus: () => pageArticles("actu", "Actus", "Toutes les nouvelles de GTA 6 dans la presse française, mises à jour chaque nuit."),
  guides: () => pageArticles("guide", "Guides et astuces", "Soluces, emplacements, méthodes pour gagner de l'argent : les guides publiés par les sites français."),
  codes: pageCodes,
  carte: pageCarte,
  videos: pageVideos,
  bonsplans: pageBonsPlans,
};

let routePrecedente = "";
function afficher() {
  if (!etat.profil) return;
  const route = (location.hash.match(/^#\/(\w+)/) || [])[1] || "accueil";
  const page = ROUTES[route] || pageAccueil;
  if (route !== routePrecedente) {
    etat.filtres.recherche = "";
    routePrecedente = route;
    window.scrollTo(0, 0);
  }
  document.querySelectorAll(".onglets a").forEach((a) => a.classList.toggle("actif", a.dataset.route === route));
  app.innerHTML = page();

  const champ = $("#recherche");
  if (champ) {
    champ.addEventListener("input", () => {
      etat.filtres.recherche = champ.value;
      const pos = champ.selectionStart;
      afficher();
      const nouveau = $("#recherche");
      nouveau.focus();
      nouveau.setSelectionRange(pos, pos);
    });
  }
  app.querySelectorAll("[data-filtre-code]").forEach((b) =>
    b.addEventListener("click", () => { etat.filtres.codes = b.dataset.filtreCode; afficher(); }));
  app.querySelectorAll("[data-filtre-video]").forEach((b) =>
    b.addEventListener("click", () => { etat.filtres.videos = b.dataset.filtreVideo; afficher(); }));
}
window.addEventListener("hashchange", afficher);

/* =====================================================================
   Démarrage
   ===================================================================== */
async function demarrer() {
  etat.profil = await stockage.profilActif();
  if (!etat.profil) return ecranProfils();
  if (!etat.profil.prenom || !CONSOLES[etat.profil.console]) return ecranReglageProfil(true);

  $(".entete").hidden = false;
  const c = etat.profil.console;
  $("#btn-profil").innerHTML = `<span class="avatar ${c}">${echapper(etat.profil.prenom[0])}</span><span class="nom">${echapper(etat.profil.prenom)}</span>`;

  const [codes, actus] = await Promise.allSettled([chargerJSON("data/codes.json"), chargerJSON("data/actus.json")]);
  etat.codes = codes.status === "fulfilled" ? codes.value : { codes: [], regles: [], sources: [], fiabilite: {}, maj: Date.now() };
  etat.actus = actus.status === "fulfilled" ? actus.value : { articles: [], videos: [] };
  etat.codesOk = new Set(await stockage.codesDebloques(etat.profil));
  await rechargerVideos();
  afficher();

  // Lien arrivé depuis le Raccourci iPhone : …/?ajouter=https://www.instagram.com/reel/…
  const params = new URLSearchParams(location.search);
  const partage = params.get("ajouter") || params.get("url") || params.get("text");
  if (partage) {
    history.replaceState(null, "", location.pathname + (location.hash || "#/videos"));
    const lien = (partage.match(/https?:\/\/\S+/) || [""])[0];
    if (lien) ouvrirAjout(lien);
  }
}

(async () => {
  try {
    await stockage.init();
    await demarrer();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<p class="vide">Le site n'a pas pu démarrer : ${echapper(e.message)}</p>`;
  }
})();
