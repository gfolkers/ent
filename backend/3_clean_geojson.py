import json
# Fonction pour nettoyer les features, ajouter des champs, en fabriquer un et renommer des champs
def nettoyer_features(features, champs_a_conserver, nouveaux_champs, nouveaux_noms_champs):
    for feature in features:
        properties = feature["properties"]
                
        # Récupérer les champs nécessaires pour construire l'adresse
        numerovoie = str(properties.get("numerovoieetablissement", "") or "").strip()
        indicerepetition = str(properties.get("indicerepetitionetablissement", "") or "").strip()
        typevoie = str(properties.get("typevoieetablissement", "") or "").strip()
        libellevoie = str(properties.get("libellevoieetablissement", "") or "").strip()
        codepostal = str(properties.get("codepostaletablissement", "") or "").strip()
        libellecommune = str(properties.get("libellecommuneetablissement", "") or "").strip()
        complementadresse = str(properties.get("complementadresseetablissement", "") or "").strip()
        
        # Construire l'adresse sans ajouter d'espaces inutiles
        adresse = " ".join(
            filter(
                None,  # Filtre pour ignorer les valeurs vides ou None
                [
                    numerovoie,
                    indicerepetition,
                    typevoie,
                    libellevoie,
                    codepostal,
                    libellecommune
                ]
            )
        )
        
        # Ajouter le complément d'adresse entre parenthèses, s'il est présent
        if complementadresse:
            adresse += f" ({complementadresse})"
        
        # Ajouter l'adresse construite dans les propriétés, sous le champ renommé
        properties["Adresse"] = adresse

        

        # Renommer les champs dans les propriétés
        for ancien_nom, nouveau_nom in nouveaux_noms_champs.items():
            if ancien_nom in properties:
                properties[nouveau_nom] = properties.pop(ancien_nom)
                
        # Supprimer les champs non conservés
        keys_a_supprimer = [key for key in properties if key not in champs_a_conserver]
        for key in keys_a_supprimer:
            del properties[key]
                

        # Ajouter les nouveaux champs avec une valeur par défaut (null)
        for champ in nouveaux_champs:
            properties[champ] = None
    
    return features

# Charger le GeoJSON depuis un fichier
def charger_geojson(nom_fichier):
    with open(nom_fichier, "r", encoding="utf-8") as f:
        data = json.load(f)
    return data

# Enregistrer le GeoJSON nettoyé
def sauvegarder_geojson(data, nom_fichier):
    with open(nom_fichier, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

# Nom du fichier source et sortant
nom_fichier_geojson = "siret_20_plus.geojson"
nom_fichier_geojson_nettoye = "siret_20_plus_alleg.geojson"

# Charger les données GeoJSON
geojson_data = charger_geojson(nom_fichier_geojson)

# Spécifier les champs que vous souhaitez conserver
champs_a_conserver = [
    "denominationunitelegale",
    "Siret",
    "Adresse",
    "Effectif",  
    "Classe",
    "emp_score"
]

# Spécifier les nouveaux champs à ajouter
nouveaux_champs = [
    "ClientPro",
    "GroupeClientPro",
    "LastOrderpro",
    "Covoiteo"
]

# Créer un dictionnaire pour renommer les champs existants
nouveaux_noms_champs = {
    "adresseentreprise": "Adresse",
    "trancheeffectifsetablissement": "Effectif",
    "classeetablissement": "Classe",
    "siret": "Siret"
}

# Nettoyer les features, ajouter et fabriquer des champs, renommer les champs
geojson_data["features"] = nettoyer_features(geojson_data["features"], champs_a_conserver, nouveaux_champs, nouveaux_noms_champs)

# Sauvegarder les nouvelles données GeoJSON
sauvegarder_geojson(geojson_data, nom_fichier_geojson_nettoye)

print(f"Fichier nettoyé, mis à jour et généré : {nom_fichier_geojson_nettoye}")
