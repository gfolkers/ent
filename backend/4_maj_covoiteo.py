import pandas as pd
import json

# Charger le fichier GeoJSON
geojson_path = 'siret_20_plus_alleg.geojson'
with open(geojson_path, 'r', encoding='utf-8') as f:
    geojson_data = json.load(f)

# Charger le fichier CSV contenant uniquement les codes SIRET
csv_path = 'siret_covoiteo.csv'
siret_df = pd.read_csv(csv_path, header=None, names=['siret'])  # Load CSV; assume SIRET is the only column
siret_list = siret_df['siret'].astype(str).tolist()  # Obtenir une liste des codes siret (convertis en chaînes de caractères)

# Initialiser un compteur pour suivre le nombre d'entreprises mises à jour
updated_count = 0

# Mettre à jour le champs 'covoiteo' dans le GeoJSON
for feature in geojson_data['features']:
    siret = feature['properties'].get('siret', None)  # Récupérer le code SIRET depuis les propriétés
    if siret in siret_list:  # Vérifier si le SIRET est dans la liste du CSV
        feature['properties']['Covoiteo'] = 'oui'
        updated_count += 1  # Incrémenter le compteur si le champ covoiteo est mis à jour
    else:
        feature['properties']['Covoiteo'] = 'non'

# Sauvegarder le GeoJSON mis à jour avec la ligne "const entrepriseLayer ="
updated_geojson_path = 'data.js'
with open(updated_geojson_path, 'w', encoding='utf-8') as f:
    # Ajouter la ligne "const entrepriseLayer ="
    f.write('const entrepriseLayer = ')
    # Ajouter le reste du GeoJSON
    json.dump(geojson_data, f, ensure_ascii=False, indent=2)

# Afficher le nombre d'entreprises mises à jour
print(f"{updated_count} entreprises ont été mises à jour avec la valeur 'oui' pour le champ covoiteo.")

# Afficher le chemin du fichier geojson mis à jour
print(f"Le fichier GeoJSON mis à jour a été sauvegardé sous : {updated_geojson_path}.")
