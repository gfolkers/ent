import json

def agreger_geojson(fichiers_entree, fichier_sortie):
    """
    Agrège plusieurs fichiers GeoJSON ayant la même structure en un seul fichier GeoJSON,
    en ajoutant un champ "emp_score" pour chaque feature correspondant à la moyenne de la classe employé.

    :param fichiers_entree: Liste des chemins des fichiers GeoJSON à agréger.
    :param fichier_sortie: Chemin du fichier GeoJSON résultant.
    """

    # Correspondance entre les fichiers et leur emp_score
    emp_scores = {
        "siret_20_a_49_salariés.geojson": 35,  # Moyenne entre 20 et 49
        "siret_50_a_99_salariés.geojson": 75,  # Moyenne entre 50 et 99
        "siret_100_a_199_salariés.geojson": 150,  # Moyenne entre 100 et 199
        "siret_200_a_249_salariés.geojson": 225,  # Moyenne entre 200 et 249
        "siret_250_a_499_salariés.geojson": 375,  # Moyenne entre 250 et 499
        "siret_500_a_999_salariés.geojson": 750,  # Moyenne entre 500 et 999
        "siret_1_000_a_1_999_salariés.geojson": 1500,  # Moyenne entre 1,000 et 1,999
        "siret_2_000_a_4_999_salariés.geojson": 3500,  # Moyenne entre 2,000 et 4,999
        "siret_5_000_a_9_999_salariés.geojson": 7500,  # Moyenne entre 5,000 et 9,999
        "siret_10_000_salariés_et_plus.geojson": 10000,  # Moyenne pour 10,000 et plus
    }

    # Liste pour stocker toutes les features
    features_total = []

    for fichier in fichiers_entree:
        try:
            # Chargement du fichier GeoJSON
            with open(fichier, "r", encoding="utf-8") as f:
                data = json.load(f)

            # Récupérer l'emp_score associé à ce fichier
            emp_score = emp_scores.get(fichier, None)
            if emp_score is None:
                print(f"Attention : aucun emp_score trouvé pour le fichier {fichier}.")
                continue

            # Ajouter 'emp_score' à chaque feature
            for feature in data.get("features", []):
                if "properties" not in feature:
                    feature["properties"] = {}
                feature["properties"]["emp_score"] = emp_score

            # Ajout des features du fichier courant dans la liste globale
            features_total.extend(data.get("features", []))
            print(f"Fichier {fichier} traité, {len(data.get('features', []))} features ajoutées.")
        except Exception as e:
            print(f"Erreur lors de la lecture du fichier {fichier}: {e}")

    # Préparation des données GeoJSON fusionnées
    donnees_agregees = {
        "type": "FeatureCollection",  # Structure standard d'un GeoJSON
        "features": features_total
    }

    # Écriture dans le fichier de sortie
    try:
        with open(fichier_sortie, "w", encoding="utf-8") as f:
            json.dump(donnees_agregees, f, ensure_ascii=False, indent=4)
            print(f"Fichier GeoJSON agrégé écrit dans : {fichier_sortie}")
    except Exception as e:
        print(f"Erreur lors de l'écriture du fichier de sortie {fichier_sortie}: {e}")

# Exemple d'utilisation
fichiers_geojson = [
    "siret_20_a_49_salariés.geojson",
    "siret_50_a_99_salariés.geojson",
    "siret_100_a_199_salariés.geojson",
    "siret_200_a_249_salariés.geojson",
    "siret_250_a_499_salariés.geojson",
    "siret_500_a_999_salariés.geojson",
    "siret_1_000_a_1_999_salariés.geojson",
    "siret_2_000_a_4_999_salariés.geojson",
    "siret_5_000_a_9_999_salariés.geojson",
    "siret_10_000_salariés_et_plus.geojson",
]
fichier_geojson_sortie = "siret_20_plus.geojson"

# Lancement de l'agrégation avec champ emp_score
agreger_geojson(fichiers_geojson, fichier_geojson_sortie)
