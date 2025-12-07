import db from './db.js';
import { generateId } from './generator.js';

// --- A. EXPORT FUNKTION ---
export async function exportDatabase() {
    try {
        // 1. Alle Rezepte aus der Datenbank holen
        const alleRezepte = await db.rezepte.toArray();
        
        // 2. In JSON-String umwandeln
        const jsonString = JSON.stringify(alleRezepte, null, 2);
        
        // 3. Temporären Download-Link erstellen
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        
        // 4. Download auslösen
        const a = document.createElement('a');
        a.href = url;
        const timestamp = new Date().toISOString().slice(0, 10);
        a.download = `rezepte_export_${timestamp}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url); // Aufräumen

        return { success: true, message: `Erfolgreich ${alleRezepte.length} Rezepte exportiert.` };

    } catch (error) {
        console.error("Exportfehler:", error);
        return { success: false, message: "Fehler beim Export der Datenbank." };
    }
}


// --- B. IMPORT FUNKTION ---
export async function importDatabase(file) {
    if (!file) return { success: false, message: "Keine Datei ausgewählt." };

    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = async (e) => {
            try {
                const importArray = JSON.parse(e.target.result);
                
                if (!Array.isArray(importArray)) {
                    reject("Importierte Datei ist kein gültiges JSON-Array.");
                    return;
                }
                
                let importierte = 0;
                let uebersprungen = 0;
                let aktien = 0;
                
                // Alle aktuellen IDs aus der Datenbank holen, um Duplikate zu prüfen
                const aktuelleIds = (await db.rezepte.toArray()).map(r => r.id);

                // Transaktion starten, um sicherzustellen, dass entweder alle oder keine gespeichert werden
                await db.transaction('rw', db.rezepte, async () => {
                    for (const rezept of importArray) {
                        if (!rezept.id) {
                            // Wenn ein importiertes Rezept keine ID hat (altes Format), neue generieren
                            rezept.id = generateId(); 
                        }

                        if (aktuelleIds.includes(rezept.id)) {
                            // Duplikat gefunden (gleiche ID)
                            
                            // Logik 1: Standardmäßig überspringen (wie im Konzept besprochen, um Dopplung zu vermeiden)
                            if (confirm(`Rezept "${rezept.titel}" existiert bereits (ID: ${rezept.id}). Überspringen (OK) oder Bestehendes überschreiben (Abbrechen)?`)) {
                                uebersprungen++;
                            } else {
                                // Überschreiben/Aktualisieren
                                await db.rezepte.put(rezept); // 'put' aktualisiert, wenn ID existiert
                                aktien++;
                            }

                        } else {
                            // Neues Rezept, hinzufügen
                            await db.rezepte.add(rezept);
                            importierte++;
                        }
                    }
                });

                resolve({ 
                    success: true, 
                    message: `Import abgeschlossen: ${importierte} neu hinzugefügt, ${aktien} aktualisiert, ${uebersprungen} übersprungen.` 
                });

            } catch (error) {
                console.error("Importfehler:", error);
                reject("Fehler beim Verarbeiten der Import-Datei.");
            }
        };

        reader.onerror = () => reject("Fehler beim Lesen der Datei.");
        reader.readAsText(file); // Datei als Text (JSON) lesen
    });
}