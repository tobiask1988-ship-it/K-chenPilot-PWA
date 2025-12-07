// Generiert eine zufällige ID (z.B. "X7aBc92")
export function generateId(length = 7) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < length; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

// Gibt das leere Struktur-Template zurück
export function getRecipeTemplate() {
    return {
        // ID lassen wir hier leer, die wird beim Speichern automatisch gesetzt
        titel: "Neues Rezept",
        zubereitungszeit_min: 0,
        kategorien: {
            typ: ["Hauptspeise"],      // Array erlauben für mehrere Typen
            ernaehrung: ["Vegetarisch"], 
            aufwand: "Mittel"
        },
        zutaten: [
            { menge: "100g", name: "Beispielzutat" }
        ],
        anleitung_schritte: [
            "1. Schritt 1...",
            "2. Schritt 2..."
        ],
        notizen: "",
        bild_dataurl: "", // Platzhalter für das Bild
        isFavorite: false, // Favorit
        isOnShoppingList: false, // Einkaufsliste
        last_cooked_date: null // <--- NEU HINZUGEFÜGT
    };
}

// NEUE FUNKTION HINZUFÜGEN:
/**
 * Skaliert das gegebene Bild auf 200x200px und konvertiert es in einen Base64 Data URL String.
 * @param {File} imageFile - Die hochgeladene Bilddatei.
 * @param {HTMLCanvasElement} canvas - Das Canvas-Element für die Verarbeitung.
 * @returns {Promise<string>} Der Base64-String des Thumbnails.
 */
export function processAndGetBase64(imageFile, canvas) {
    return new Promise((resolve, reject) => {
        const ctx = canvas.getContext('2d');
        const img = new Image();
        
        // FileReader liest die lokale Datei
        const reader = new FileReader();
        reader.onload = function(e) {
            img.onload = function() {
                const targetSize = 200;
                
                // Canvas leeren und Größe setzen
                canvas.width = targetSize;
                canvas.height = targetSize;
                
                // Bild auf die gewünschte Größe skalieren und auf das Canvas zeichnen
                ctx.drawImage(img, 0, 0, targetSize, targetSize);
                
                // Das Canvas-Bild als JPEG (für kleinere Dateigröße) im Base64-Format ausgeben
                // Qualität 0.8 ist ein guter Kompromiss
                const dataUrl = canvas.toDataURL('image/jpeg', 0.8); 
                
                resolve(dataUrl); // Den fertigen String zurückgeben
            };
            img.onerror = reject;
            img.src = e.target.result; // Bild aus dem gelesenen Data URL laden
        };
        reader.onerror = reject;
        reader.readAsDataURL(imageFile); // Die Datei als Data URL lesen
    });
}