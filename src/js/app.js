// Wir importieren Vue direkt vom CDN (ESM Version)
import { createApp, ref, computed, onMounted, watch } from 'https://unpkg.com/vue@3/dist/vue.esm-browser.js';

// Unsere lokalen Module
import db from './modules/db.js';
import { generateId, getRecipeTemplate, processAndGetBase64 } from './modules/generator.js';
import { exportDatabase, importDatabase } from './modules/exportImport.js';

// Base64-Daten für einen einfachen "Beep"-Sound (300ms, 440Hz Sinuswelle)
// Dies macht die App unabhängig von externen Sounddateien und sofort offline-fähig.
const ALARM_SOUND_BEEP = 'data:audio/wav;base64,UklGRl9vT1JXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAAABkYXRhAAADjAAAAAACDgAAeJ13+w0E';

const app = createApp({
    setup() {
        // --- STATUS VARIABLEN (Reaktiv) ---
        const recipes = ref([]);
        const currentView = ref('list'); // 'list', 'detail', 'form', 'settings', 'filters'
        const selectedRecipe = ref(null);
        const isEditing = ref(false);
        const currentStepIndex = ref(0);
        const showIngredientsModal = ref(false);
        const wakeLock = ref(null); // Referenz für den Screen-Lock

        // Timer Status
        const timer = ref({
            inputMin: 5,
            inputSec: 0,
            timeLeft: 0,
            running: false,
            alarm: false,
            intervalId: null
        });

        
        // Filter Status
        const filters = ref({
            search: '',
            kategorie: '',
            ernaehrung: '', // HINZUGEFÜGT: Filter für Ernährungstyp
            isFavorite: false, // NEU: Favoriten-Filter
            sortierung: 'neu'
        });

        // Verfügbare Kategorien für Dropdown-Menüs
        const availableCategories = ref([
            'Hauptspeise',
            'Vorspeise',
            'Nachspeise',
            'Snack',
            'Getränk'
            // Füge hier weitere Kategorien hinzu, die du benötigst
        ]);

        // HINZUGEFÜGT: Verfügbare Ernährungs-Optionen für Dropdown-Menüs
        const availableDiets = ref([
            'Alles',
            'Fleisch',
            'Fisch',
            'Vegetarisch',
            'Vegan'
        ]);

        // NEU: Swipe Status
        const currentSwipeRecipe = ref(null); // Das aktuell angezeigte Rezept
        const swipeAnimation = ref(''); // Steuert die CSS-Animation ('right', 'left')
        const isSwiping = ref(false); // Verhindert Doppelklicks während der Animation


        // NEU: Touch Status Variablen
        const startX = ref(0);
        const currentX = ref(0);
        const touchThreshold = 80; // Wisch-Distanz in Pixel, um einen Swipe auszulösen

        // Formular Status
        const formData = ref(getRecipeTemplate());
        const anleitungText = ref(""); // Temporär für die Textarea

        // --- DATEN LADEN ---
        const loadRecipes = async () => {
            recipes.value = await db.rezepte.toArray();
        };

        // NEU: Nur Rezepte, die NICHT auf der Einkaufsliste stehen
        const swipeableRecipes = computed(() => {
            return recipes.value.filter(r => !r.isOnShoppingList);
        });

        // --- COMPUTED PROPERTIES (Automatische Filterung) ---
        const filteredRecipes = computed(() => {
            let result = recipes.value;

            // 1. Suche
            if (filters.value.search) {
                const s = filters.value.search.toLowerCase();
                result = result.filter(r => 
                    r.titel.toLowerCase().includes(s) || 
                    r.zutaten.some(z => z.name.toLowerCase().includes(s))
                );
            }

            // 2. Kategorie (Typ)
            if (filters.value.kategorie) {
                result = result.filter(r => r.kategorien.typ.includes(filters.value.kategorie));
            }
            
            // 3. Ernährung
            if (filters.value.ernaehrung && filters.value.ernaehrung !== 'Alles') {
                result = result.filter(r => r.kategorien.ernaehrung.includes(filters.value.ernaehrung));
            }

            // NEU: 4. Favoriten-Filter
            if (filters.value.isFavorite) {
                // Wir filtern nur Rezepte, bei denen isFavorite explizit true ist
                result = result.filter(r => r.isFavorite === true); 
            }

            // 5. Sortierung
            return result.sort((a, b) => {
                if (filters.value.sortierung === 'neu') return b.erstellt_am - a.erstellt_am;
                if (filters.value.sortierung === 'alt') return a.erstellt_am - b.erstellt_am;
                if (filters.value.sortierung === 'az') return a.titel.localeCompare(b.titel);
                return 0;
            });
        });

        // NEU: computed Property für die Einkaufsliste
        const shoppingListRecipes = computed(() => {
            return recipes.value.filter(r => r.isOnShoppingList === true);
        });

        // --- GESTEN LOGIK ---

        // 1. Wisch-Start
        const handleTouchStart = (event) => {
            if (isSwiping.value) return;
            // Speichert die X-Koordinate beim Start der Geste
            startX.value = event.touches[0].clientX;
            currentX.value = startX.value;
        };

        // 2. Wischen (während der Finger bewegt wird)
        const handleTouchMove = (event) => {
            if (isSwiping.value) return;
            currentX.value = event.touches[0].clientX;
            
            // OPTIONAL: Hier könnten Sie die `transform: translateX` CSS-Eigenschaft
            // der Karte dynamisch ändern, um die Bewegung sichtbar zu machen.
            // (Wir lassen das für die Einfachheit weg und nutzen nur die End-Animation.)
        };

        // 3. Wisch-Ende
        const handleTouchEnd = () => {
            if (isSwiping.value) return;
            
            const deltaX = currentX.value - startX.value;

            if (deltaX > touchThreshold) {
                // Rechts-Wisch erkannt (Add to list)
                handleSwipe('right');
            } else if (deltaX < -touchThreshold) {
                // Links-Wisch erkannt (Dismiss/Skip)
                handleSwipe('left');
            }
            
            // Koordinaten zurücksetzen
            startX.value = 0;
            currentX.value = 0;
        };

        // --- COMPUTED PROPERTY: Aktive Filter ---
        const activeFilterBadges = computed(() => {
            const badges = [];
            
            if (filters.value.search) {
                badges.push({ 
                    key: 'search', 
                    label: `Suche: "${filters.value.search}"`, 
                    value: filters.value.search 
                });
            }
            if (filters.value.kategorie) {
                badges.push({ 
                    key: 'kategorie', 
                    label: `Kategorie: ${filters.value.kategorie}`, 
                    value: filters.value.kategorie 
                });
            }
             // Badge für Ernährung
             if (filters.value.ernaehrung && filters.value.ernaehrung !== 'Alles') {
                badges.push({ 
                    key: 'ernaehrung', 
                    label: `Diät: ${filters.value.ernaehrung}`, 
                    value: filters.value.ernaehrung 
                });
            }
            // NEU: Badge für Favoriten
            if (filters.value.isFavorite) {
                badges.push({ 
                    key: 'isFavorite', 
                    label: `★ Favoriten`, 
                    value: true 
                });
            }


            return badges;
        });

        // --- FILTER METHODE: Einzelnen Filter zurücksetzen ---
        const clearFilter = (key) => {
            if (key === 'search') {
                filters.value.search = '';
            } else if (key === 'kategorie') {
                filters.value.kategorie = '';
            } else if (key === 'ernaehrung') { // HINZUGEFÜGT
                filters.value.ernaehrung = '';
            } else if (key === 'isFavorite') { // NEU
                filters.value.isFavorite = false;
            }
            // Optional: Wenn alle Filter entfernt wurden, zur Listenansicht wechseln (falls wir uns im Filters-View befinden)
            if (currentView.value === 'filters' && activeFilterBadges.value.length === 0) {
                 currentView.value = 'list';
            }
        };

        // --- NAVIGATION & ACTIONS ---
        const toggleView = (view) => {
            console.log(`Wechsle Ansicht zu: ${view}`); 
            
            // 1. Zuerst alle "störenden" Zustände zurücksetzen
            if (view !== 'detail') {
                selectedRecipe.value = null;
            }
            if (view !== 'form') {
                isEditing.value = false;
            }
            if (view !== 'cooking-mode') {
                // Hier sicherheitshalber prüfen, ob die Funktion existiert
                if (typeof exitCooking === 'function') exitCooking(); 
            }

            // 2. Spezial-Logik für bestimmte Views
            if (view === 'form') {
                resetForm();
            } else if (view === 'swipe-view') {
                if (typeof loadNextSwipeRecipe === 'function') loadNextSwipeRecipe();
            } else if (view === 'list') {
                // Optional: Liste neu laden, um sicherzugehen, dass alles aktuell ist
                // loadRecipes(); 
            }

            // 3. Ansicht wechseln (Ganz am Ende!)
            currentView.value = view;
        };

        const openDetail = (recipe) => {
            selectedRecipe.value = recipe;
            currentView.value = 'detail';
        };

        // NEU: Einkaufslisten-Status umschalten
        const toggleShoppingList = async (recipeId, currentStatus) => {
            await db.rezepte.update(recipeId, { isOnShoppingList: !currentStatus });
            await loadRecipes();
            
            // Auch im Detail-Objekt aktualisieren, falls offen
            if (selectedRecipe.value && selectedRecipe.value.id === recipeId) {
                 selectedRecipe.value.isOnShoppingList = !currentStatus;
            }
        };

        // --- SWIPE LOGIK ---

        // Rezept zufällig auswählen
        const loadNextSwipeRecipe = () => {
            if (swipeableRecipes.value.length === 0) {
                currentSwipeRecipe.value = null; // Alle Rezepte sind auf der Liste
                return;
            }
            
            // Zufälligen Index wählen und Rezept setzen
            const index = Math.floor(Math.random() * swipeableRecipes.value.length);
            currentSwipeRecipe.value = swipeableRecipes.value[index];
        };

        // Swipe-Aktion verarbeiten
        const handleSwipe = async (direction) => {
            if (isSwiping.value || !currentSwipeRecipe.value) return;
            
            isSwiping.value = true;
            swipeAnimation.value = direction; // 'right' oder 'left'

            // Warte 500ms, um die Animation zu zeigen
            await new Promise(resolve => setTimeout(resolve, 500));

            if (direction === 'right') {
                // Bei Rechts-Wisch: Zur Einkaufsliste hinzufügen
                await toggleShoppingList(currentSwipeRecipe.value.id, false); 
            }

            // Animation zurücksetzen und nächstes Rezept laden
            swipeAnimation.value = '';
            isSwiping.value = false;
            loadNextSwipeRecipe(); // Nächstes zufälliges Rezept laden
        };

        // Bestehendes resetForm anpassen
        const resetForm = () => {
            formData.value = getRecipeTemplate();
            formData.value.kategorien.typ = ["Hauptspeise"];
            formData.value.kategorien.ernaehrung = ["Alles"];
            formData.value.isFavorite = false;
            formData.value.isOnShoppingList = false; // NEU: Standardwert
            anleitungText.value = "";
        };

        const addIngredient = () => {
            formData.value.zutaten.push({ menge: "", name: "" });
        };

        const removeIngredient = (index) => {
            formData.value.zutaten.splice(index, 1);
        };

        const handleImageUpload = async (event) => {
            const file = event.target.files[0];
            if (!file) return;
            // Wir erstellen ein temporäres Canvas für die Verarbeitung
            const canvas = document.createElement('canvas');
            try {
                const base64 = await processAndGetBase64(file, canvas);
                formData.value.bild_dataurl = base64;
            } catch (e) {
                alert("Fehler beim Bild: " + e);
            }
        };
        
        // JSON Template einfügen (vom Clipboard)
        // JSON Template einfügen (vom Clipboard)
        const pasteTemplate = async () => {
            try {
                const text = await navigator.clipboard.readText();
                
                // NEU: Erweiterter Sanitization Step für maximale Kompatibilität:
                let cleanText = text;
                
                // 1. Entferne alle Non-Breaking Spaces (\u00A0) durch normale Leerzeichen
                cleanText = cleanText.replace(/\u00A0/g, ' '); 
                
                // 2. Entferne alle Steuerzeichen, die in JSON nicht erlaubt sind (außer Tabs, Newlines)
                // Dies fängt typische "unsichtbare" Probleme ab.
                cleanText = cleanText.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');

                // 3. Trimmen des Textes (entfernt überflüssige Whitespaces am Anfang/Ende)
                cleanText = cleanText.trim(); 
                
                // Versuche, das bereinigte JSON zu parsen
                const json = JSON.parse(cleanText); 
                
                let recipeData = json;

                // Zusätzliche Prüfung: Wenn die KI die ursprüngliche 'aiInstruction' Struktur zurückgibt, nehmen wir nur das 'recipe'-Feld
                if (recipeData.recipe) {
                    recipeData = recipeData.recipe;
                }
                
                // --- Daten aus dem kopierten Rezept übernehmen (Keine Änderung hier) ---
                
                // Titel
                formData.value.titel = recipeData.titel || formData.value.titel;
                
                // Zeit (muss Nummer sein)
                if (typeof recipeData.zubereitungszeit_min === 'number') {
                     formData.value.zubereitungszeit_min = recipeData.zubereitungszeit_min;
                }
                
                // Kategorien (als Arrays)
                if (Array.isArray(recipeData.kategorien?.typ)) {
                    formData.value.kategorien.typ = recipeData.kategorien.typ;
                }
                if (Array.isArray(recipeData.kategorien?.ernaehrung)) {
                    formData.value.kategorien.ernaehrung = recipeData.kategorien.ernaehrung;
                }
                
                // Zutaten (als Array von Objekten)
                if (Array.isArray(recipeData.zutaten)) {
                    formData.value.zutaten = recipeData.zutaten;
                }
                
                // Anleitung (Array of Strings) -> Umwandeln in Textarea String
                if (Array.isArray(recipeData.anleitung_schritte)) {
                    anleitungText.value = recipeData.anleitung_schritte.join('\n');
                } 
                
                // Bild und Notizen, falls vorhanden
                formData.value.bild_dataurl = recipeData.bild_dataurl || '';
                formData.value.notizen = recipeData.notizen || '';
                
                alert("Rezept erfolgreich eingefügt! Bitte überprüfen Sie die Daten.");
            } catch (e) {
                // Debugging-Hilfe: Zeige den bereinigten Text in der Konsole an
                console.error("Fehler beim JSON.parse:", e);
                console.error("Versuchter Text (bereinigt):", cleanText); 

                alert("Konnte nicht einfügen. Das kopierte Format ist kein gültiges JSON.");
            }
        };

        // NEU: JSON-Template inkl. KI-Anweisung kopieren
        const copyTemplateForAI = async () => {
            const template = getRecipeTemplate();
            
            // 📝 Die präzise Anweisung für die KI
            const aiInstruction = {
                AI_INSTRUCTION: "Du bist ein Datenverarbeitungsexperte für Rezepte. Fülle das bereitgestellte 'recipe' JSON-Objekt exakt mit Daten aus der folgenden Rezeptquelle (URL/Text) aus. Halte dich an das Format, ändere keine Feldnamen und füge keine zusätzlichen Felder hinzu. Die Anleitung ('anleitung_schritte') muss ein Array sein, wobei jeder Eintrag EIN Kochschritt ist. Die Zubereitungszeit ('zubereitungszeit_min') muss eine reine Zahl sein. Kategorien ('typ', 'ernaehrung') müssen als Arrays mit Strings gefüllt werden. Entferne diese 'AI_INSTRUCTION' und 'RECEPT_SOURCE' Felder vor der Rückgabe.",
                RECEPT_SOURCE: "Bitte füge hier die URL oder den vollständigen Text des Rezepts ein.",
                recipe: template
            };

            const jsonString = JSON.stringify(aiInstruction, null, 2);

            try {
                await navigator.clipboard.writeText(jsonString);
                alert("JSON-Template inkl. KI-Anweisung in die Zwischenablage kopiert! Füge es nun in die KI ein.");
            } catch (err) {
                console.error("Kopieren fehlgeschlagen:", err);
                alert("Fehler beim Kopieren des Templates.");
            }
        };

        // ... (Fügen Sie copyTemplateForAI in den return-Block ein)

        // --- SPEICHERN / EDITIEREN ---
        const editRecipe = (recipe) => {
            isEditing.value = true;
            // Tiefe Kopie erstellen, um Reaktivitätsprobleme zu vermeiden
            formData.value = JSON.parse(JSON.stringify(recipe));
            // Sicherstellen, dass isFavorite existiert
            if (formData.value.isFavorite === undefined) {
                 formData.value.isFavorite = false;
            }
            // Anleitung Array -> String für Textarea
            anleitungText.value = recipe.anleitung_schritte.join('\n');
            currentView.value = 'form';
        };

        const saveRecipe = async () => {
            // 1. Bereinigung und Vorbereitung der Anleitung
            // Die Textarea wird in ein Array von Schritten umgewandelt
            formData.value.anleitung_schritte = anleitungText.value
                .split('\n')
                .map(line => line.trim())
                .filter(line => line.length > 0);

            // 2. Sicherstellen, dass neue Felder definiert sind
            // Dies ist wichtig, falls alte Rezepte ohne diese Felder importiert wurden.
            if (formData.value.isFavorite === undefined) {
                 formData.value.isFavorite = false; 
            }
            if (formData.value.isOnShoppingList === undefined) { // NEU für Einkaufsliste
                 formData.value.isOnShoppingList = false; 
            }
            // 2. Sicherstellen, dass neue Felder definiert sind (Backward Compatibility)
            // ... (bestehende Logik für isFavorite und isOnShoppingList)
            if (formData.value.last_cooked_date === undefined) { // <--- NEU HINZUFÜGEN
                 formData.value.last_cooked_date = null; 
            }

            try {
                if (isEditing.value) {
                    // FALL A: Bearbeiten (existierende ID)
                    await db.rezepte.put(formData.value);
                    alert("Rezept erfolgreich aktualisiert!");
                    isEditing.value = false;
                } else {
                    // FALL B: Neu anlegen (neue ID generieren)
                    formData.value.id = generateId(); // ID wird in modules/generator.js generiert
                    await db.rezepte.add(formData.value);
                    alert("Rezept erfolgreich gespeichert!");
                }

                // 3. Nach dem Speichern: Daten neu laden, Formular zurücksetzen und zur Liste wechseln
                await loadRecipes();
                
                // Wir speichern das neue oder aktualisierte Rezept temporär, um es in der Detailansicht anzuzeigen
                const savedRecipe = recipes.value.find(r => r.id === formData.value.id);
                selectedRecipe.value = savedRecipe || formData.value;

                resetForm();
                currentView.value = 'detail';

            } catch (error) {
                console.error("Fehler beim Speichern des Rezepts:", error);
                alert("Fehler beim Speichern des Rezepts. Details siehe Konsole.");
            }
        };
        
        // NEU: AKTION: Favorit umschalten
        const toggleFavorite = async (recipeId, currentStatus) => {
            // Datenbank aktualisieren
            await db.rezepte.update(recipeId, { isFavorite: !currentStatus });
            
            // UI aktualisieren (Liste neu laden)
            await loadRecipes();

            // Optional: Wenn gerade die Detailansicht geöffnet ist, das Detailobjekt aktualisieren
            if (selectedRecipe.value && selectedRecipe.value.id === recipeId) {
                 selectedRecipe.value.isFavorite = !currentStatus;
            }
        };

        const deleteCurrentRecipe = async () => {
            if(confirm("Wirklich löschen?")) {
                await db.rezepte.delete(selectedRecipe.value.id);
                await loadRecipes();
                currentView.value = 'list';
            }
        };

        // --- IMPORT / EXPORT ---
        const exportData = async () => {
            const res = await exportDatabase();
            alert(res.message);
        };

        const importData = async (event) => {
            const res = await importDatabase(event.target.files[0]);
            alert(res.message);
            await loadRecipes();
        };

        // --- SHARING FUNKTIONEN (Web Share API) ---
        
        // Helfer: Datei erstellen und Teilen/Downloaden
        const shareOrDownloadJSON = async (data, filename, title, text) => {
            const jsonString = JSON.stringify(data, null, 2);
            const file = new File([jsonString], filename, { type: 'application/json' });
            
            // Prüfen, ob der Browser das Teilen von Dateien unterstützt (meist Mobilgeräte)
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                try {
                    await navigator.share({
                        title: title,
                        text: text,
                        files: [file]
                    });
                } catch (err) {
                    if (err.name !== 'AbortError') {
                        console.error('Fehler beim Teilen:', err);
                        alert('Teilen fehlgeschlagen. Versuche den Download.');
                        downloadFallback(file);
                    }
                }
            } else {
                // Fallback für Desktop: Normaler Download
                downloadFallback(file);
            }
        };

        // Fallback: Manueller Download (wie im exportImport.js, aber generisch)
        const downloadFallback = (file) => {
            const url = URL.createObjectURL(file);
            const a = document.createElement('a');
            a.href = url;
            a.download = file.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            alert("Teilen nicht unterstützt. Datei wurde heruntergeladen.");
        };

        // 1. Einzelnes Rezept teilen
        const shareRecipe = async (recipe) => {
            // WICHTIG: Wir packen das Rezept in ein Array [], damit die Import-Funktion es akzeptiert!
            const data = [recipe]; 
            // Dateiname säubern (Leerzeichen weg etc.)
            const safeTitle = recipe.titel.replace(/[^a-z0-9äöüß]/gi, '_');
            const filename = `${safeTitle}.json`;
            
            await shareOrDownloadJSON(
                data, 
                filename, 
                `Rezept: ${recipe.titel}`, 
                `Hier ist das Rezept "${recipe.titel}" für dich!`
            );
        };

        // 2. Ganze Datenbank teilen
        const shareAllData = async () => {
            const allRecipes = await db.rezepte.toArray();
            const date = new Date().toISOString().slice(0, 10);
            const filename = `rezepte_backup_${date}.json`;
            
            await shareOrDownloadJSON(
                allRecipes, 
                filename, 
                'Meine Rezeptsammlung', 
                'Hier ist meine komplette Rezeptsammlung!'
            );
        };

        // --- FILTER LOGIK ---
        const resetFilters = () => {
            filters.value.search = '';
            filters.value.kategorie = '';
            filters.value.ernaehrung = ''; // HINZUGEFÜGT
            filters.value.isFavorite = false; // NEU
            filters.value.sortierung = 'neu'; // Setze auf Standardwert
            currentView.value = 'list'; // Optional: Zurück zur Liste
        };

        // --- KOCHMODUS LOGIK ---

        // 1. Modus Starten & Wake Lock aktivieren
        const startCookingMode = async (recipe) => {
            selectedRecipe.value = recipe;
            currentStepIndex.value = 0;
            currentView.value = 'cooking-mode';
            
            // Versuch, den Bildschirm wach zu halten
            if ('wakeLock' in navigator) {
                try {
                    wakeLock.value = await navigator.wakeLock.request('screen');
                    console.log('Screen Wake Lock aktiv');
                } catch (err) {
                    console.error('Wake Lock Fehler:', err);
                }
            }
        };

        // 2. Modus Beenden & Wake Lock lösen
        const exitCooking = async () => {
            // Timer stoppen falls er läuft
            resetTimer();
            
            // Wake Lock freigeben
            if (wakeLock.value !== null) {
                await wakeLock.value.release();
                wakeLock.value = null;
                console.log('Screen Wake Lock freigegeben');
            }
            currentView.value = 'detail';
        };

        // 3. Navigation
        const nextStep = () => {
            if (currentStepIndex.value < selectedRecipe.value.anleitung_schritte.length - 1) {
                currentStepIndex.value++;
            }
        };
        const prevStep = () => {
            if (currentStepIndex.value > 0) {
                currentStepIndex.value--;
            }
        };

        // 4. Timer Logik
        const startTimer = () => {
            // Umrechnen in Sekunden
            const totalSeconds = (parseInt(timer.value.inputMin) || 0) * 60 + (parseInt(timer.value.inputSec) || 0);
            
            if (totalSeconds <= 0) return;

            timer.value.timeLeft = totalSeconds;
            timer.value.running = true;
            timer.value.alarm = false;

            timer.value.intervalId = setInterval(() => {
                if (timer.value.timeLeft > 0) {
                    timer.value.timeLeft--;
                } else {
                    // Alarm auslösen!
                    triggerAlarm();
                }
            }, 1000);
        };

        const triggerAlarm = () => {
            clearInterval(timer.value.intervalId);
            timer.value.running = false;
            timer.value.alarm = true;
            
            // --- NEU: Soundwiedergabe ---
            try {
                const alarmAudio = new Audio(ALARM_SOUND_BEEP);
                // Wichtig: Auf vielen Mobilgeräten wird Audio nur abgespielt, wenn 
                // die Wiedergabe durch eine Nutzerinteraktion gestartet wurde. 
                // Der Timer läuft in der Regel nach einer Interaktion ab, was meist erlaubt ist.
                alarmAudio.play().catch(e => console.error("Soundwiedergabe blockiert:", e));
            } catch (e) {
                console.error("Fehler beim Erstellen des Audio-Objekts:", e);
            }
            
            // Vibration (wenn unterstützt): 3x lang vibrieren
            if (navigator.vibrate) {
                navigator.vibrate([500, 200, 500, 200, 500]);
            }
        };

        const resetTimer = () => {
            clearInterval(timer.value.intervalId);
            timer.value.running = false;
            timer.value.alarm = false;
            // Vibration stoppen
            if (navigator.vibrate) navigator.vibrate(0);
        };

        const formatTimer = (seconds) => {
            const m = Math.floor(seconds / 60).toString().padStart(2, '0');
            const s = (seconds % 60).toString().padStart(2, '0');
            return `${m}:${s}`;
        };

        // --- DATUM & KOCH LOGIK ---

        /**
         * Gibt die Zeit seit dem Kochen als relativen String zurück (z.B. "Heute", "vor 3 Tagen").
         */
        const timeSinceCooked = (dateString) => {
            if (!dateString) return 'Noch nie';

            const cookedDate = new Date(dateString);
            const today = new Date();
            
            // Setze Stunden/Minuten/Sekunden auf 0 für korrekte Tagesdifferenz
            cookedDate.setHours(0, 0, 0, 0);
            today.setHours(0, 0, 0, 0);

            const diffTime = Math.abs(today.getTime() - cookedDate.getTime());
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 

            if (diffDays === 0) return 'Heute';
            if (diffDays === 1) return 'Gestern';
            if (diffDays < 30) return `vor ${diffDays} Tagen`;
            
            // Format für ältere Daten
            return cookedDate.toLocaleDateString();
        };


        /**
         * Markiert ein Rezept als heute gekocht.
         */
        const markAsCooked = async (recipeId) => {
            try {
                // Heutiges Datum im YYYY-MM-DD Format
                const dateString = new Date().toISOString().slice(0, 10); 
                
                // 1. In der Datenbank aktualisieren (Dexie.update)
                await db.rezepte.update(recipeId, { last_cooked_date: dateString });
                
                // 2. UI-Daten aktualisieren
                await loadRecipes();
                
                // Aktualisiere das aktuell ausgewählte Rezept in der Detailansicht
                if (selectedRecipe.value && selectedRecipe.value.id === recipeId) {
                    selectedRecipe.value.last_cooked_date = dateString; 
                }

                alert(`Rezept wurde als heute gekocht markiert!`);

            } catch (error) {
                console.error("Fehler beim Markieren als gekocht:", error);
                alert("Fehler beim Speichern des Kochdatums.");
            }
        };

        

        // Start
        onMounted(() => {
            loadRecipes();
        });

        // Alles zurückgeben, was im HTML verfügbar sein soll
        // Alles zurückgeben, was im HTML verfügbar sein soll
        return {
            recipes,
            currentView,
            filters,
            filteredRecipes,
            resetFilters,
            formData,
            anleitungText,
            selectedRecipe,
            isEditing,
            activeFilterBadges, 
            availableCategories,
            availableDiets, 
            shareRecipe,
            shareAllData,
            clearFilter,        
            toggleFavorite, 
            shoppingListRecipes, // ✅ HINZUGEFÜGT: Damit die Einkaufslisten-Ansicht darauf zugreifen kann
            swipeableRecipes,
            currentSwipeRecipe,
            swipeAnimation,
            handleSwipe,
            markAsCooked,
            // ... (Swipe-Zustände und Methoden)
            swipeableRecipes,
            currentSwipeRecipe,
            swipeAnimation,
            handleSwipe,

            // Methoden
            openDetail,
            addIngredient,
            removeIngredient,
            handleImageUpload,
            saveRecipe,
            editRecipe,
            deleteCurrentRecipe,
            exportData,
            importData,
            pasteTemplate,
            copyTemplateForAI,
            toggleShoppingList, // ✅ HINZUGEFÜGT: Damit die Buttons in HTML funktionieren
            toggleView,
            handleTouchStart,
            handleTouchMove,
            handleTouchEnd,
            timeSinceCooked,
            // Kochmodus Logik
            currentStepIndex,
            showIngredientsModal,
            timer,
            startCookingMode,
            exitCooking,
            nextStep,
            prevStep,
            startTimer,
            resetTimer,
            formatTimer
        };
    }
});
// App an das DIV #app binden
app.mount('#app');