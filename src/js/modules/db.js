// Wir greifen auf die globale Variable 'Dexie' zu, die wir im HTML geladen haben.
const db = new Dexie("RezepteAppDB");

// Definition des Schemas (Version 1)
// 'id' ist unser Hauptschlüssel (muss eindeutig sein)
// Die anderen Felder sind Indexe für schnelles Suchen/Filtern
db.version(1).stores({
    rezepte: 'id, titel, zubereitungszeit_min, kategorien.typ, kategorien.ernaehrung'
});

// Exportieren der Datenbank-Instanz, damit andere Dateien sie nutzen können
export default db;