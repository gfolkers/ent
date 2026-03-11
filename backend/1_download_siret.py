import requests
from tqdm import tqdm  # Barre de progression

# Liste des communes du ptu de toulouse 2024
communes = [
    "AIGREFEUILLE",
    "AUCAMVILLE",
    "AUREVILLE",
    "AUSSONNE",
    "AUZEVILLE-TOLOSANE",
    "AUZIELLE",
    "AYGUESVIVES",
    "BALMA",
    "BAZIEGE",
    "BEAUPUY",
    "BEAUZELLE",
    "BELBERAUD",
    "BELBEZE-DE-LAURAGAIS",
    "BLAGNAC",
    "BONREPOS-SUR-AUSSONNELLE",
    "BRAGAYRAC",
    "BRAX",
    "BRUGUIERES",
    "CASTANET-TOLOSAN",
    "CASTELGINEST",
    "CASTELMAUROU",
    "CLERMONT-LE-FORT",
    "COLOMIERS",
    "CORNEBARRIEU",
    "CORRONSAC",
    "CUGNAUX",
    "DEYME",
    "DONNEVILLE",
    "DREMIL-LAFAGE",
    "EAUNES",
    "EMPEAUX",
    "ESCALQUENS",
    "ESPANES",
    "FENOUILLET",
    "FLOURENS",
    "FONBEAUZARD",
    "FONSORBES",
    "FONTENILLES",
    "FOURQUEVAUX",
    "FROUZINS",
    "GAGNAC-SUR-GARONNE",
    "GOYRANS",
    "GRATENTOUR",
    "ISSUS",
    "L'UNION",
    "LA SALVETAT-SAINT-GILLES",
    "LABARTHE-SUR-LEZE",
    "LABASTIDE-BEAUVOIR",
    "LABASTIDE-SAINT-SERNIN",
    "LABASTIDETTE",
    "LABEGE",
    "LACROIX-FALGARDE",
    "LAMASQUERE",
    "LASSERRE-PRADERE",
    "LAUNAGUET",
    "LAUZERVILLE",
    "LAVERNOSE-LACASSE",
    "LE FAUGA",
    "LEGUEVIN",
    "LESPINASSE",
    "LEVIGNAC",
    "MERENVIELLE",
    "MERVILLA",
    "MONDONVILLE",
    "MONDOUZIL",
    "MONS",
    "MONTBERON",
    "MONTBRUN-LAURAGAIS",
    "MONTGISCARD",
    "MONTLAUR",
    "MONTRABE",
    "MURET",
    "NOUEILLES",
    "ODARS",
    "PECHABOU",
    "PECHBONNIEU",
    "PECHBUSQUE",
    "PIBRAC",
    "PIN-BALMA",
    "PINS-JUSTARET",
    "PINSAGUEL",
    "PLAISANCE-DU-TOUCH",
    "POMPERTUZAT",
    "PORTET-SUR-GARONNE",
    "POUZE",
    "QUINT-FONSEGRIVES",
    "RAMONVILLE-SAINT-AGNE",
    "REBIGUE",
    "ROQUES",
    "ROQUETTES",
    "ROUFFIAC-TOLOSAN",
    "SABONNERES",
    "SAIGUEDE",
    "SAINT-ALBAN",
    "SAINT-CLAR-DE-RIVIERE",
    "SAINT-GENIES-BELLEVUE",
    "SAINT-HILAIRE",
    "SAINT-JEAN",
    "SAINT-JORY",
    "SAINT-LOUP-CAMMAS",
    "SAINT-LYS",
    "SAINT-ORENS-DE-GAMEVILLE",
    "SAINT-THOMAS",
    "SAINTE-LIVRADE",
    "SAUBENS",
    "SEILH",
    "SEYSSES",
    "TOULOUSE",
    "TOURNEFEUILLE",
    "VARENNES",
    "VIEILLE-TOULOUSE",
    "VIGOULET-AUZIL",
    "VILLATE",
    "VILLENEUVE-TOLOSANE"
]
# Base URL
BASE_URL = "https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/economicref-france-sirene-v3/exports/geojson"

# Liste des tranches d'effectifs
tranches_effectifs = [
    "10 à 19 salariés", "20 à 49 salariés", "50 à 99 salariés",
    "100 à 199 salariés", "200 à 249 salariés", "250 à 499 salariés",
    "500 à 999 salariés", "1 000 à 1 999 salariés", "2 000 à 4 999 salariés",
    "5 000 à 9 999 salariés", "10 000 salariés et plus"
]

# Fonction de création d'URL
def creer_url(base_url, tranche_effectifs, communes):
    communes_params = "&".join(
        [f"refine=libellecommuneetablissement%3A%22{commune}%22" for commune in communes]
    )
    return (
        f"{base_url}?lang=fr&refine=etatadministratifetablissement%3A%22Actif%22"
        f"&refine=departementetablissement%3A%22Haute-Garonne%22"
        f"&refine=trancheeffectifsetablissement%3A%22{tranche_effectifs}%22"
        f"&{communes_params}"
        "&facet=libellecommuneetablissement&timezone=Europe%2FBerlin"
    )

# Fonction pour télécharger les données
def telecharger_donnees(url, fichier_sortie):
    try:
        print(f"Téléchargement des données vers le fichier : {fichier_sortie}")
        response = requests.get(url, stream=True)
        response.raise_for_status()

        taille_totale = int(response.headers.get('content-length', 0))
        with open(fichier_sortie, "wb") as file, tqdm(
            desc=f"Téléchargement ({fichier_sortie})",
            total=taille_totale,
            unit="o",
            unit_scale=True,
            unit_divisor=1024,
        ) as barre_progression:
            for chunk in response.iter_content(chunk_size=8192):
                file.write(chunk)
                barre_progression.update(len(chunk))

        print(f"Les données ont été téléchargées avec succès dans {fichier_sortie}.")

    except requests.exceptions.RequestException as e:
        print(f"Une erreur est survenue : {e}")

# Main: Téléchargement des données pour chaque tranche
for tranche in tranches_effectifs:
    fichier_sortie = f"siret_{tranche.replace(' ', '_').replace('à', 'a').replace(',', '_')}.geojson"
    url = creer_url(BASE_URL, tranche, communes)
    telecharger_donnees(url, fichier_sortie)