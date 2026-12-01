"""Collecte les actus, guides, bons plans et vidéos GTA 6 en français.

Lancé chaque nuit par GitHub Actions (.github/workflows/actus.yml),
ou à la main :  python scripts/fetch_news.py
Écrit data/actus.json. Uniquement la bibliothèque standard de Python.
"""
from __future__ import annotations

import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
SORTIE = RACINE / "data" / "actus.json"

# ---------------------------------------------------------------------------
# Sources. Pour ajouter un site : une ligne (nom, url du flux RSS).
# ---------------------------------------------------------------------------
FLUX_ARTICLES = [
    ("Google Actualités", "https://news.google.com/rss/search?q=%22GTA%206%22%20OR%20%22GTA%20VI%22&hl=fr&gl=FR&ceid=FR:fr"),
    ("Jeuxvideo.com", "https://www.jeuxvideo.com/rss/rss.xml"),
    ("Gamekult", "https://www.gamekult.com/feed.xml"),
    ("Gameblog", "https://www.gameblog.fr/rss.php"),
    ("JVFrance", "https://www.jvfrance.com/feed/"),
    ("Xboxygen", "https://www.xboxygen.com/spip.php?page=backend"),
    ("PlayStation Blog", "https://blog.fr.playstation.com/feed/"),
    ("Xbox Wire", "https://news.xbox.com/fr-fr/feed/"),
    ("Dealabs", "https://www.dealabs.com/rss/groupe/jeux-video"),
    ("Journal du Geek", "https://www.journaldugeek.com/feed/"),
    ("Dexerto", "https://www.dexerto.fr/feed/"),
    ("ActuGaming", "https://www.actugaming.net/feed/"),
    ("GamerGen", "https://www.gamergen.com/rss"),
    ("Numerama", "https://www.numerama.com/feed/"),
    ("01net", "https://www.01net.com/feed/"),
    ("Clubic", "https://www.clubic.com/feed/news.rss"),
    ("Frandroid", "https://www.frandroid.com/feed"),
]

# Chaînes YouTube : (nom affiché, channel_id). Seules les vidéos GTA 6 sont gardées.
# Pour trouver l'identifiant d'une chaîne : voir README.md.
CHAINES_YOUTUBE = [
    ("Rockstar Games", "UCULwHhkI31JHAKe57LZdzcA"),
    ("Jeuxvideo.com", "UC3_fHjAxelWsOll8RxWtUDg"),
]

GTA6 = re.compile(r"\bGTA\s?(6|VI)\b|Grand Theft Auto\s?(6|VI)\b", re.I)
GUIDE = re.compile(
    r"guide|astuce|soluce|comment (trouver|obtenir|débloquer|gagner|faire|réussir|avoir)|où trouver|"
    r"emplacement|tous les |toutes les |débloquer|gagner de l'argent|argent facile|code|tuto|conseil|meilleur",
    re.I,
)
BON_PLAN = re.compile(
    r"\bpromo|bon plan|\bprix\b|réduction|moins cher|\d\s?€|euros|soldes|black friday|précommande|\bdeal\b",
    re.I,
)

GARDER_JOURS = 45
MAX_ARTICLES = 200
MAX_VIDEOS = 60
UA = "Mozilla/5.0 (compatible; gta6-hub-famille/1.0; lecteur RSS)"
ATOM = "{http://www.w3.org/2005/Atom}"
YT = "{http://www.youtube.com/xml/schemas/2015}"
MEDIA = "{http://search.yahoo.com/mrss/}"


def telecharger(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "fr-FR,fr"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def texte(el) -> str:
    return (el.text or "").strip() if el is not None else ""


def nettoyer(s: str, longueur: int = 220) -> str:
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    s = re.sub(r"\s+", " ", s).strip()
    return s if len(s) <= longueur else s[: longueur - 1].rsplit(" ", 1)[0] + "…"


def date_iso(s: str) -> str:
    if not s:
        return datetime.now(timezone.utc).isoformat()
    try:
        d = parsedate_to_datetime(s)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except ValueError:
            return datetime.now(timezone.utc).isoformat()
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc).isoformat()


def classer(titre: str, resume: str, source: str) -> str:
    t = f"{titre} {resume}"
    if source == "Dealabs" or BON_PLAN.search(titre):
        return "bonplan"
    if GUIDE.search(t):
        return "guide"
    return "actu"


def lire_articles(source: str, url: str) -> list[dict]:
    racine = ET.fromstring(telecharger(url))
    sortie = []
    for item in racine.iter("item"):
        titre = nettoyer(texte(item.find("title")), 300)
        lien = texte(item.find("link"))
        resume = nettoyer(texte(item.find("description")))
        nom_source = source
        if source == "Google Actualités":
            src = item.find("source")
            if src is not None and src.text:
                nom_source = src.text.strip()
                titre = re.sub(r"\s+-\s+" + re.escape(nom_source) + r"$", "", titre)
            resume = ""  # le résumé Google ne contient que le titre répété
        if not titre or not lien.startswith("http") or not GTA6.search(f"{titre} {resume}"):
            continue
        sortie.append({
            "titre": titre,
            "url": lien,
            "source": nom_source,
            "date": date_iso(texte(item.find("pubDate"))),
            "resume": resume,
            "type": classer(titre, resume, source),
        })
    return sortie


def lire_youtube(nom: str, channel_id: str) -> list[dict]:
    racine = ET.fromstring(telecharger(f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"))
    sortie = []
    for e in racine.iter(f"{ATOM}entry"):
        titre = texte(e.find(f"{ATOM}title"))
        vid = texte(e.find(f"{YT}videoId"))
        desc = texte(e.find(f"{MEDIA}group/{MEDIA}description"))
        if not vid or not GTA6.search(f"{titre} {desc}"):
            continue
        sortie.append({
            "titre": titre,
            "url": f"https://www.youtube.com/watch?v={vid}",
            "id": vid,
            "chaine": nom,
            "date": date_iso(texte(e.find(f"{ATOM}published"))),
        })
    return sortie


def lien_google_web(url: str) -> str:
    """Les liens /rss/articles/ de Google Actualités sont bloqués dans un navigateur
    (« We're sorry… automated queries »). La version web /articles/ redirige vers l'article."""
    m = re.match(r"https://news\.google\.com/rss/articles/([^?]+)", url)
    return f"https://news.google.com/articles/{m.group(1)}?hl=fr&gl=FR&ceid=FR:fr" if m else url


def est_google(a: dict) -> bool:
    return "news.google.com" in a["url"]


def cle(titre: str) -> str:
    return re.sub(r"[^a-z0-9]", "", titre.lower())[:80]


def main() -> int:
    ancien = {"articles": [], "videos": []}
    if SORTIE.exists():
        try:
            ancien = json.loads(SORTIE.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            pass

    articles, videos, erreurs = [], [], []
    for nom, url in FLUX_ARTICLES:
        try:
            articles += lire_articles(nom, url)
        except Exception as exc:  # un flux en panne ne bloque pas les autres
            erreurs.append(f"{nom}: {exc}")
    for nom, cid in CHAINES_YOUTUBE:
        try:
            videos += lire_youtube(nom, cid)
        except Exception as exc:
            erreurs.append(f"YouTube {nom}: {exc}")

    limite = (datetime.now(timezone.utc) - timedelta(days=GARDER_JOURS)).isoformat()

    # Fusion avec l'historique : les nouveaux d'abord, doublons retirés.
    # Pour un même article, on préfère le lien direct du site à celui de Google Actualités.
    par_cle: dict[str, dict] = {}
    for a in sorted(articles, key=lambda a: a["date"], reverse=True) + ancien.get("articles", []):
        if a["date"] < limite:
            continue
        a["url"] = lien_google_web(a["url"])
        k = cle(a["titre"])
        if k not in par_cle or (est_google(par_cle[k]) and not est_google(a)):
            par_cle[k] = a
    fusion = sorted(par_cle.values(), key=lambda a: a["date"], reverse=True)

    vus_v, fusion_v = set(), []
    for v in videos + ancien.get("videos", []):
        if v["id"] in vus_v:
            continue
        vus_v.add(v["id"])
        fusion_v.append(v)
    fusion_v.sort(key=lambda v: v["date"], reverse=True)

    resultat = {
        "maj": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "articles": fusion[:MAX_ARTICLES],
        "videos": fusion_v[:MAX_VIDEOS],
        "erreurs": erreurs,
    }
    SORTIE.parent.mkdir(parents=True, exist_ok=True)
    SORTIE.write_text(json.dumps(resultat, ensure_ascii=False, indent=1), encoding="utf-8")

    par_type = {t: sum(1 for a in resultat["articles"] if a["type"] == t) for t in ("actu", "guide", "bonplan")}
    print(f"{len(resultat['articles'])} articles {par_type}, {len(resultat['videos'])} vidéos")
    for e in erreurs:
        print("  ! " + e, file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
