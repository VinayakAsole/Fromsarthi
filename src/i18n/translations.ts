export type Lang = 'en' | 'mr' | 'hi'

export const LANG_OPTIONS: { code: Lang; label: string; nativeLabel: string }[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिंदी' },
]

// Flat key structure — every UI string lives here.
// Components call t('key') and get the active language string.
const translations: Record<string, Record<Lang, string>> = {
  // App Shell
  'app.name': {
    en: 'FormSarthi',
    mr: 'फॉर्मसारथी',
    hi: 'फॉर्मसारथी',
  },
  'app.tagline': {
    en: 'Smart Exam & Scholarship Document Assistant',
    mr: 'स्मार्ट परीक्षा आणि शिष्यवृत्ती दस्तऐवज सहाय्यक',
    hi: 'स्मार्ट परीक्षा और छात्रवृत्ति दस्तावेज़ सहायक',
  },
  'app.powered_by': {
    en: 'Powered by Vinayak Asole',
    mr: 'विनायक असोले द्वारे संचालित',
    hi: 'विनायक असोले द्वारा संचालित',
  },

  // Nav
  'nav.vault': { en: 'Vault', mr: 'तिजोरी', hi: 'तिजोरी' },
  'nav.resizer': { en: 'Resizer', mr: 'रिसाइझर', hi: 'रिसाइज़र' },
  'nav.convert': { en: 'Convert', mr: 'कन्व्हर्टर', hi: 'कन्वर्टर' },
  'nav.ask': { en: 'Ask', mr: 'विचारा', hi: 'पूछें' },
  'nav.settings': { en: 'Settings', mr: 'सेटिंग्ज', hi: 'सेटिंग्स' },
  'nav.notifications': { en: 'Notifications', mr: 'सूचना', hi: 'सूचनाएँ' },
  'nav.tutorial': { en: 'Tutorial', mr: 'मार्गदर्शक', hi: 'ट्यूटोरियल' },
  'nav.install_app': { en: 'Install App', mr: 'अॅप इन्स्टॉल करा', hi: 'ऐप इंस्टॉल करें' },
  'nav.lock_vault': { en: 'Lock Vault', mr: 'तिजोरी लॉक करा', hi: 'तिजोरी लॉक करें' },
  'nav.hide_bar': { en: 'Hide top bar', mr: 'वरचा बार लपवा', hi: 'ऊपरी बार छिपाएँ' },
  'nav.show_bar': { en: 'Show top bar', mr: 'वरचा बार दाखवा', hi: 'ऊपरी बार दिखाएँ' },
  'common.show': { en: 'Show', mr: 'दाखवा', hi: 'दिखाएँ' },
  'common.hide': { en: 'Hide', mr: 'लपवा', hi: 'छिपाएँ' },
  'nav.collapse': { en: 'Collapse sidebar', mr: 'साइडबार लहान करा', hi: 'साइडबार छोटा करें' },
  'nav.expand': { en: 'Expand sidebar', mr: 'साइडबार मोठा करा', hi: 'साइडबार बड़ा करें' },

  // Vault Page
  'vault.title': { en: 'Document Vault', mr: 'दस्तऐवज तिजोरी', hi: 'दस्तावेज़ तिजोरी' },
  'vault.subtitle': {
    en: "Originals stay in this browser's IndexedDB with verified dates and fields",
    mr: 'मूळ फायली या ब्राउझरमध्ये सुरक्षित आहेत, तारीख व माहिती तपासलेली आहे',
    hi: 'मूल फ़ाइलें इस ब्राउज़र में सुरक्षित हैं, तारीख और जानकारी सत्यापित है',
  },
  'vault.upload': { en: 'Upload document', mr: 'दस्तऐवज अपलोड करा', hi: 'दस्तावेज़ अपलोड करें' },
  'vault.load_samples': { en: 'Load sample docs', mr: 'नमुना दस्तऐवज लोड करा', hi: 'नमूना दस्तावेज़ लोड करें' },
  'vault.search': {
    en: 'Search by document, seat number, certificate number',
    mr: 'दस्तऐवज, बैठक क्रमांक किंवा प्रमाणपत्र क्रमांकाने शोधा',
    hi: 'दस्तावेज़, सीट नंबर या प्रमाणपत्र संख्या से खोजें',
  },
  'vault.drop_title': {
    en: 'Drop your first certificate, marksheet, or photo',
    mr: 'तुमचे पहिले प्रमाणपत्र, गुणपत्रिका किंवा फोटो टाका',
    hi: 'अपना पहला प्रमाणपत्र, मार्कशीट या फ़ोटो यहाँ डालें',
  },
  'vault.drop_hint': {
    en: 'Supports high-resolution JPG, PNG, and PDF. Files stay locally in this browser and are checked for expiry rules automatically.',
    mr: 'JPG, PNG आणि PDF ला सपोर्ट. फायली ब्राउझरमध्ये राहतात आणि मुदतवाढ आपोआप तपासली जाते.',
    hi: 'JPG, PNG और PDF सपोर्ट करता है। फ़ाइलें ब्राउज़र में रहती हैं और एक्सपायरी ऑटो-चेक होती है।',
  },
  'vault.all': { en: 'All', mr: 'सर्व', hi: 'सभी' },
  'vault.open_resizer': { en: 'Open in Resizer', mr: 'रिसाइझरमध्ये उघडा', hi: 'रिसाइज़र में खोलें' },
  'vault.export_locked': { en: 'Export locked', mr: 'एक्सपोर्ट लॉक', hi: 'एक्सपोर्ट लॉक' },
  'vault.verify_edit': { en: 'Verify / edit', mr: 'तपासा / संपादन', hi: 'जाँचें / संपादित करें' },
  'vault.delete': { en: 'Delete from Vault', mr: 'तिजोरीतून काढा', hi: 'तिजोरी से हटाएँ' },
  'vault.confirm_delete': { en: 'Delete', mr: 'काढा', hi: 'हटाएँ' },
  'vault.stat_documents': { en: 'Documents', mr: 'दस्तऐवज', hi: 'दस्तावेज़' },
  'vault.stat_alerts': { en: 'Alerts', mr: 'सूचना', hi: 'अलर्ट' },
  'vault.doc_singular': { en: 'doc', mr: 'फाईल', hi: 'दस्तावेज़' },
  'vault.doc_plural': { en: 'docs', mr: 'फायली', hi: 'दस्तावेज़' },
  'vault.issued': { en: 'Issued', mr: 'जारी', hi: 'जारी' },
  'vault.valid_up_to': { en: 'Valid up to', mr: 'वैधता', hi: 'वैधता' },
  'vault.expired_banner': {
    en: 'Expired documents are blocked from portal export and copy',
    mr: 'मुदत संपलेले दस्तऐवज पोर्टल एक्सपोर्ट आणि कॉपीसाठी ब्लॉक आहेत',
    hi: 'एक्सपायर्ड दस्तावेज़ पोर्टल एक्सपोर्ट और कॉपी से ब्लॉक हैं',
  },
  'vault.expiring_banner': {
    en: 'Time-sensitive documents need renewal soon',
    mr: 'मुदत-संवेदनशील दस्तऐवजांचे लवकर नूतनीकरण करा',
    hi: 'समय-संवेदनशील दस्तावेज़ों का जल्द नवीनीकरण करें',
  },

  // Verification Modal
  'verify.title': { en: 'Verify document details', mr: 'दस्तऐवज तपशील तपासा', hi: 'दस्तावेज़ विवरण सत्यापित करें' },
  'verify.hint': {
    en: 'Confirm exact digits (0 vs O) and expiry dates before saving to Vault',
    mr: 'तिजोरीत सेव करण्यापूर्वी अचूक अंक (0 vs O) आणि मुदत तारीख तपासा',
    hi: 'तिजोरी में सेव करने से पहले सही अंक (0 vs O) और एक्सपायरी तारीख जाँचें',
  },
  'verify.extract_ai': { en: 'Auto-extract with Gemini', mr: 'जेमिनीने ऑटो-एक्स्ट्रॅक्ट करा', hi: 'जेमिनी से ऑटो-एक्स्ट्रैक्ट करें' },
  'verify.extracting': { en: 'Extracting fields...', mr: 'माहिती काढत आहे...', hi: 'जानकारी निकाल रहे हैं...' },
  'verify.category': { en: 'Category', mr: 'वर्ग', hi: 'श्रेणी' },
  'verify.doc_title': { en: 'Document title', mr: 'दस्तऐवज शीर्षक', hi: 'दस्तावेज़ शीर्षक' },
  'verify.time_sensitive': {
    en: 'Time-sensitive certificate (track expiry & FY guardrail)',
    mr: 'मुदत-संवेदनशील प्रमाणपत्र (मुदत आणि आर्थिक वर्ष तपासा)',
    hi: 'समय-संवेदनशील प्रमाणपत्र (एक्सपायरी और वित्तीय वर्ष जाँचें)',
  },
  'verify.issue_date': { en: 'Issue date', mr: 'जारी तारीख', hi: 'जारी तारीख' },
  'verify.expiry_date': { en: 'Valid up to / expiry date', mr: 'वैधता / मुदत तारीख', hi: 'वैधता / एक्सपायरी तारीख' },
  'verify.fields': { en: 'Extracted fields', mr: 'काढलेली माहिती', hi: 'निकाली गई जानकारी' },
  'verify.add_field': { en: 'Add field', mr: 'फील्ड जोडा', hi: 'फ़ील्ड जोड़ें' },
  'verify.cancel': { en: 'Cancel', mr: 'रद्द करा', hi: 'रद्द करें' },
  'verify.save': { en: 'Confirm & save to Vault', mr: 'पुष्टी करा आणि तिजोरीत सेव करा', hi: 'पुष्टि करें और तिजोरी में सेव करें' },
  'verify.title_required': { en: 'Document title is required.', mr: 'दस्तऐवज शीर्षक आवश्यक आहे.', hi: 'दस्तावेज़ शीर्षक आवश्यक है।' },

  // Resizer
  'resizer.title': { en: 'Precision Resizer Studio', mr: 'प्रिसिजन रिसाइझर स्टुडिओ', hi: 'प्रिसिजन रिसाइज़र स्टूडियो' },
  'resizer.subtitle': {
    en: 'Crop to portal aspect ratio and solve exact Min–Max KB ranges locally',
    mr: 'पोर्टल प्रमाणात क्रॉप करा आणि अचूक Min–Max KB स्थानिक पातळीवर सोडवा',
    hi: 'पोर्टल अनुपात में क्रॉप करें और सटीक Min–Max KB लोकल स्तर पर हल करें',
  },
  'resizer.quick_upload': { en: 'Quick upload image', mr: 'त्वरित इमेज अपलोड', hi: 'त्वरित इमेज अपलोड' },
  'resizer.source': { en: 'Source from Vault', mr: 'तिजोरीतून स्रोत', hi: 'तिजोरी से स्रोत' },
  'resizer.panel_title': { en: 'Source & presets', mr: 'स्रोत आणि प्रीसेट', hi: 'स्रोत और प्रीसेट' },
  'resizer.select_doc': { en: 'Select a Vault document...', mr: 'तिजोरीतील दस्तऐवज निवडा...', hi: 'तिजोरी से दस्तावेज़ चुनें...' },
  'resizer.preset': { en: 'Exam & scholarship preset', mr: 'परीक्षा आणि शिष्यवृत्ती प्रीसेट', hi: 'परीक्षा और छात्रवृत्ति प्रीसेट' },
  'resizer.custom_preset': { en: 'Custom', mr: 'कस्टम', hi: 'कस्टम' },
  'resizer.custom_specs': { en: 'Custom specs', mr: 'कस्टम मापे', hi: 'कस्टम माप' },
  'resizer.dimensions': { en: 'Dimensions & KB target', mr: 'परिमाणे आणि KB लक्ष्य', hi: 'आयाम और KB लक्ष्य' },
  'resizer.width': { en: 'Width', mr: 'रुंदी', hi: 'चौड़ाई' },
  'resizer.height': { en: 'Height', mr: 'उंची', hi: 'ऊँचाई' },
  'resizer.min_kb': { en: 'Min KB', mr: 'किमान KB', hi: 'न्यूनतम KB' },
  'resizer.max_kb': { en: 'Max KB', mr: 'कमाल KB', hi: 'अधिकतम KB' },
  'resizer.format': { en: 'Format', mr: 'फॉरमॅट', hi: 'फ़ॉर्मेट' },
  'resizer.lock_aspect': { en: 'Lock crop aspect ratio', mr: 'क्रॉप गुणोत्तर लॉक करा', hi: 'क्रॉप अनुपात लॉक करें' },
  'resizer.process': { en: 'Crop & fit to KB range', mr: 'क्रॉप करा आणि KB रेंजमध्ये बसवा', hi: 'क्रॉप करें और KB रेंज में फिट करें' },
  'resizer.solving': { en: 'Solving exact KB range...', mr: 'अचूक KB रेंज सोडवत आहे...', hi: 'सटीक KB रेंज हल कर रहे हैं...' },
  'resizer.blocked': { en: 'Export blocked — document expired', mr: 'एक्सपोर्ट ब्लॉक — दस्तऐवज मुदत संपली', hi: 'एक्सपोर्ट ब्लॉक — दस्तावेज़ एक्सपायर्ड' },
  'resizer.download': { en: 'Download', mr: 'डाउनलोड', hi: 'डाउनलोड' },
  'resizer.zoom': { en: 'Zoom', mr: 'झूम', hi: 'ज़ूम' },
  'resizer.kb_solver': { en: 'KB range solver', mr: 'KB रेंज सोल्व्हर', hi: 'KB रेंज सॉल्वर' },
  'resizer.empty_hint': {
    en: 'Select a document (image or PDF) from Vault or upload a file to crop',
    mr: 'क्रॉप करण्यासाठी तिजोरीतून दस्तऐवज (इमेज किंवा PDF) निवडा किंवा फाइल अपलोड करा',
    hi: 'क्रॉप करने के लिए तिजोरी से दस्तावेज़ (इमेज या PDF) चुनें या फ़ाइल अपलोड करें',
  },
  'resizer.prev_page': { en: 'Prev page', mr: 'मागील पान', hi: 'पिछला पृष्ठ' },
  'resizer.next_page': { en: 'Next page', mr: 'पुढील पान', hi: 'अगला पृष्ठ' },
  'resizer.page': { en: 'Page', mr: 'पान', hi: 'पृष्ठ' },
  'resizer.invalid_dims': { en: 'Width and Height must be greater than 0.', mr: 'रुंदी आणि उंची 0 पेक्षा जास्त हवी.', hi: 'चौड़ाई और ऊँचाई 0 से अधिक होनी चाहिए।' },
  'resizer.max_dims': { en: 'Width and Height cannot exceed 6000 px.', mr: 'रुंदी आणि उंची 6000 px पेक्षा जास्त नसावी.', hi: 'चौड़ाई और ऊँचाई 6000 px से अधिक नहीं हो सकती।' },
  'resizer.invalid_kb': { en: 'Max KB must be at least 1 and not less than Min KB.', mr: 'कमाल KB किमान 1 आणि किमान KB पेक्षा जास्त हवा.', hi: 'अधिकतम KB कम से कम 1 और न्यूनतम KB से कम नहीं होना चाहिए।' },

  // Converter
  'convert.title': { en: 'Universal File Converter', mr: 'युनिव्हर्सल फाइल कन्व्हर्टर', hi: 'यूनिवर्सल फ़ाइल कन्वर्टर' },
  'convert.subtitle': {
    en: 'Search any conversion (PDF to JPG, Images to PDF, JSON to CSV, SVG, ICO) — 100% local in your browser',
    mr: 'कोणतीही रूपांतरण पद्धत शोधा (PDF ते JPG, इमेज ते PDF, JSON ते CSV) — पूर्णपणे ब्राउझरमध्ये',
    hi: 'कोई भी कन्वर्ज़न खोजें (PDF से JPG, इमेज से PDF, JSON से CSV) — 100% आपके ब्राउज़र में',
  },
  'convert.search': {
    en: 'Search conversion (e.g., PDF to JPG, PNG to PDF, JSON to CSV)',
    mr: 'रूपांतरण शोधा (उदा. PDF to JPG, PNG to PDF, CSV)',
    hi: 'कन्वर्ज़न खोजें (जैसे PDF to JPG, PNG to PDF, CSV)',
  },
  'convert.choose_mode': { en: 'Conversion type', mr: 'रूपांतरण प्रकार', hi: 'कन्वर्ज़न प्रकार' },
  'convert.group_images': { en: 'Images', mr: 'इमेजेस', hi: 'इमेज' },
  'convert.group_text_data': { en: 'Text & Data', mr: 'टेक्स्ट आणि डेटा', hi: 'टेक्स्ट और डेटा' },
  'convert.action': { en: 'Convert', mr: 'कन्व्हर्ट करा', hi: 'कन्वर्ट करें' },
  'convert.converting': { en: 'Converting...', mr: 'रूपांतरण सुरू आहे...', hi: 'कन्वर्ट हो रहा है...' },

  // Assistant
  'assistant.title': { en: 'Form Q&A Assistant', mr: 'फॉर्म प्रश्नोत्तर सहाय्यक', hi: 'फॉर्म प्रश्नोत्तर सहायक' },
  'assistant.subtitle': {
    en: 'Ask by text or voice for exact fields with 1-click copy and expiry checks',
    mr: 'अचूक माहितीसाठी टेक्स्ट किंवा आवाजाने विचारा, 1-क्लिक कॉपी आणि मुदत तपासणी',
    hi: 'सटीक जानकारी के लिए टेक्स्ट या आवाज़ से पूछें, 1-क्लिक कॉपी और एक्सपायरी जाँच',
  },
  'assistant.placeholder': {
    en: 'Ask for a seat number, certificate number, or validity',
    mr: 'बैठक क्रमांक, प्रमाणपत्र क्रमांक किंवा वैधता विचारा',
    hi: 'सीट नंबर, प्रमाणपत्र संख्या या वैधता पूछें',
  },
  'assistant.ask': { en: 'Ask', mr: 'विचारा', hi: 'पूछें' },
  'assistant.copy': { en: 'Copy', mr: 'कॉपी', hi: 'कॉपी' },
  'assistant.copied': { en: 'Copied', mr: 'कॉपी झाले', hi: 'कॉपी हो गया' },
  'assistant.copy_blocked': { en: 'Copy blocked (expired)', mr: 'कॉपी ब्लॉक (मुदत संपली)', hi: 'कॉपी ब्लॉक (एक्सपायर्ड)' },
  'assistant.read_aloud': { en: 'Read answer aloud', mr: 'उत्तर मोठ्याने वाचा', hi: 'उत्तर ज़ोर से पढ़ें' },
  'assistant.voice_lang': { en: 'Voice language', mr: 'आवाजाची भाषा', hi: 'आवाज़ की भाषा' },
  'assistant.prompt_1': {
    en: 'What is my 10th seat number?',
    mr: 'माझा 10वी बैठक क्रमांक काय आहे?',
    hi: 'मेरा 10वीं का सीट नंबर क्या है?',
  },
  'assistant.prompt_2': {
    en: 'Is my Non-Creamy Layer certificate still valid?',
    mr: 'माझे नॉन-क्रिमी लेयर प्रमाणपत्र अजून वैध आहे का?',
    hi: 'क्या मेरा नॉन-क्रीमी लेयर प्रमाणपत्र अभी भी वैध है?',
  },
  'assistant.prompt_3': {
    en: 'Give me my income certificate number and issue date',
    mr: 'माझा उत्पन्न प्रमाणपत्र क्रमांक आणि जारी तारीख सांगा',
    hi: 'मुझे मेरा आय प्रमाणपत्र नंबर और जारी होने की तारीख बताएं',
  },
  'assistant.prompt_4': {
    en: 'What is my bank IFSC and Aadhaar DBT status?',
    mr: 'माझा बँक IFSC आणि आधार DBT स्टेटस काय आहे?',
    hi: 'मेरा बैंक IFSC और आधार DBT स्टेटस क्या है?',
  },

  // Settings
  'settings.title': { en: 'Settings', mr: 'सेटिंग्ज', hi: 'सेटिंग्स' },
  'settings.lock': { en: 'Lock', mr: 'लॉक', hi: 'लॉक' },
  'settings.sign_out': { en: 'Sign out', mr: 'साइन आउट', hi: 'साइन आउट' },
  'settings.biometrics': { en: 'Biometric passkeys', mr: 'बायोमेट्रिक पासकी', hi: 'बायोमेट्रिक पासकी' },
  'settings.add_biometric': { en: 'Add biometric', mr: 'बायोमेट्रिक जोडा', hi: 'बायोमेट्रिक जोड़ें' },
  'settings.appearance': { en: 'Appearance', mr: 'स्वरूप', hi: 'दिखावट' },
  'settings.dark': { en: 'Dark', mr: 'गडद', hi: 'डार्क' },
  'settings.light': { en: 'Light', mr: 'उजळ', hi: 'लाइट' },
  'settings.language': { en: 'Language', mr: 'भाषा', hi: 'भाषा' },
  'settings.backup_title': { en: 'Encrypted Backup (.fsbackup)', mr: 'एनक्रिप्टेड बॅकअप (.fsbackup)', hi: 'एन्क्रिप्टेड बैकअप (.fsbackup)' },
  'settings.backup_hint': {
    en: 'Export or restore your AES-256 encrypted documents on a new phone',
    mr: 'नवीन फोनवर तुमचे AES-256 एनक्रिप्टेड दस्तऐवज एक्सपोर्ट किंवा रिस्टोअर करा',
    hi: 'नए फ़ोन पर अपने AES-256 एन्क्रिप्टेड दस्तावेज़ एक्सपोर्ट या रिस्टोर करें',
  },
  'settings.export_backup': { en: 'Export backup', mr: 'बॅकअप एक्सपोर्ट करा', hi: 'बैकअप एक्सपोर्ट करें' },
  'settings.restore_backup': { en: 'Restore backup', mr: 'बॅकअप रिस्टोअर करा', hi: 'बैकअप रिस्टोर करें' },
  'settings.clear_vault': { en: 'Clear Vault', mr: 'तिजोरी रिकामी करा', hi: 'तिजोरी खाली करें' },
  'settings.confirm_clear': { en: 'Confirm delete all', mr: 'सर्व काढण्याची पुष्टी करा', hi: 'सभी हटाने की पुष्टि करें' },
  'settings.vault_data': { en: 'Local Vault data', mr: 'स्थानिक तिजोरी डेटा', hi: 'लोकल तिजोरी डेटा' },
  'settings.remove_docs_hint': {
    en: 'Remove only your encrypted documents',
    mr: 'फक्त तुमचे एनक्रिप्टेड दस्तऐवज काढा',
    hi: 'केवल अपने एन्क्रिप्टेड दस्तावेज़ हटाएँ',
  },
  'settings.vault_data_hint': { en: 'Remove all documents from IndexedDB', mr: 'IndexedDB मधून सर्व दस्तऐवज काढा', hi: 'IndexedDB से सभी दस्तावेज़ हटाएँ' },
  'settings.save': { en: 'Save changes', mr: 'बदल सेव करा', hi: 'बदलाव सेव करें' },

  // Status
  'status.valid': { en: 'Valid', mr: 'वैध', hi: 'वैध' },
  'status.expiring_soon': { en: 'Expiring soon', mr: 'लवकरच मुदत संपेल', hi: 'जल्द एक्सपायर होगा' },
  'status.expired': { en: 'Expired', mr: 'मुदत संपली', hi: 'एक्सपायर्ड' },

  // Groups
  'group.identity_banking': { en: 'Identity & banking', mr: 'ओळख आणि बँकिंग', hi: 'पहचान और बैंकिंग' },
  'group.education': { en: 'Education', mr: 'शिक्षण', hi: 'शिक्षा' },
  'group.eligibility_reservation': { en: 'Eligibility & reservation', mr: 'पात्रता आणि आरक्षण', hi: 'पात्रता और आरक्षण' },
  'group.biometrics': { en: 'Biometrics', mr: 'बायोमेट्रिक्स', hi: 'बायोमेट्रिक्स' },

  // Onboarding
  'onboard.welcome': { en: 'Welcome to FormSarthi', mr: 'फॉर्मसारथीमध्ये आपले स्वागत आहे', hi: 'फॉर्मसारथी में आपका स्वागत है' },
  'onboard.welcome_desc': {
    en: 'Your personal assistant for government exam forms and scholarship portals. All your documents stay private in this browser — nothing is uploaded to any server.',
    mr: 'सरकारी परीक्षा फॉर्म आणि शिष्यवृत्ती पोर्टलसाठी तुमचा वैयक्तिक सहाय्यक. तुमचे सर्व दस्तऐवज या ब्राउझरमध्ये खाजगी राहतात — कोणत्याही सर्व्हरवर अपलोड होत नाही.',
    hi: 'सरकारी परीक्षा फॉर्म और छात्रवृत्ति पोर्टल के लिए आपका निजी सहायक। आपके सभी दस्तावेज़ इस ब्राउज़र में प्राइवेट रहते हैं — किसी सर्वर पर अपलोड नहीं होते।',
  },
  'onboard.vault_title': { en: 'Store & verify documents', mr: 'दस्तऐवज साठवा आणि तपासा', hi: 'दस्तावेज़ स्टोर और सत्यापित करें' },
  'onboard.vault_desc': {
    en: 'Upload certificates, marksheets, and IDs. AI auto-extracts key fields like seat numbers and certificate numbers. Time-sensitive certificates are tracked for expiry — expired documents are blocked from export.',
    mr: 'प्रमाणपत्रे, गुणपत्रिका आणि ओळखपत्रे अपलोड करा. AI बैठक क्रमांक, प्रमाणपत्र क्रमांक इत्यादी मुख्य माहिती ऑटो-एक्स्ट्रॅक्ट करतो. मुदत-संवेदनशील प्रमाणपत्रांची मुदत ट्रॅक केली जाते — मुदत संपलेले दस्तऐवज एक्सपोर्ट ब्लॉक आहेत.',
    hi: 'प्रमाणपत्र, मार्कशीट और पहचानपत्र अपलोड करें। AI सीट नंबर, प्रमाणपत्र संख्या जैसी मुख्य जानकारी ऑटो-एक्स्ट्रैक्ट करता है। समय-संवेदनशील प्रमाणपत्रों की एक्सपायरी ट्रैक होती है — एक्सपायर्ड दस्तावेज़ एक्सपोर्ट से ब्लॉक हैं।',
  },
  'onboard.resizer_title': { en: 'Resize for portals', mr: 'पोर्टलसाठी रिसाइझ करा', hi: 'पोर्टल के लिए रिसाइज़ करें' },
  'onboard.resizer_desc': {
    en: 'MPSC wants 200×230 px and 20–50 KB? One click. The binary-search KB solver hits the exact range every time — including padding for tiny signatures that compress below the minimum.',
    mr: 'MPSC ला 200×230 px आणि 20–50 KB हवे? एक क्लिक. बायनरी-सर्च KB सोल्व्हर दरवेळी अचूक रेंजमध्ये बसवतो — अगदी लहान सहीसाठी पॅडिंगसह.',
    hi: 'MPSC को 200×230 px और 20–50 KB चाहिए? एक क्लिक। बाइनरी-सर्च KB सॉल्वर हर बार सटीक रेंज में फिट करता है — छोटी सिग्नेचर के लिए पैडिंग सहित।',
  },
  'onboard.convert_title': { en: 'Universal file converter', mr: 'युनिव्हर्सल फाइल कन्व्हर्टर', hi: 'यूनिवर्सल फ़ाइल कन्वर्टर' },
  'onboard.convert_desc': {
    en: 'Convert PDF to JPG/PNG, combine images into PDF, merge PDFs, extract text, or convert CSV, JSON, Markdown, SVG, and ICO right in your browser.',
    mr: 'PDF मधून JPG/PNG बनवा, इमेजेसचे PDF करा, PDF एकत्र करा किंवा CSV, JSON, Markdown आणि ICO थेट ब्राउझरमध्ये रूपांतरित करा.',
    hi: 'PDF से JPG/PNG बनाएँ, इमेज को PDF में बदलें, PDF मर्ज करें या CSV, JSON, Markdown और ICO सीधे ब्राउज़र में कन्वर्ट करें।',
  },
  'onboard.ask_title': { en: 'Ask by voice or text', mr: 'आवाज किंवा टेक्स्टने विचारा', hi: 'आवाज़ या टेक्स्ट से पूछें' },
  'onboard.ask_desc': {
    en: '"What is my 10th seat number?" — speak or type, get the exact value from your Vault, and copy it into the portal in one click. Expired documents are flagged so you never submit an invalid certificate.',
    mr: '"माझा 10वी बैठक क्रमांक काय आहे?" — बोला किंवा टाइप करा, तिजोरीतून अचूक मूल्य मिळवा आणि एका क्लिकने पोर्टलमध्ये कॉपी करा. मुदत संपलेले दस्तऐवज चिन्हांकित आहेत म्हणजे अवैध प्रमाणपत्र सबमिट होणार नाही.',
    hi: '"मेरा 10वीं का सीट नंबर क्या है?" — बोलें या टाइप करें, तिजोरी से सटीक मान पाएँ और एक क्लिक में पोर्टल में कॉपी करें। एक्सपायर्ड दस्तावेज़ चिह्नित हैं ताकि आप अमान्य प्रमाणपत्र सबमिट न करें।',
  },
  'onboard.get_started': { en: 'Get started', mr: 'सुरू करा', hi: 'शुरू करें' },
  'onboard.next': { en: 'Next', mr: 'पुढे', hi: 'अगला' },
  'onboard.prev': { en: 'Back', mr: 'मागे', hi: 'पीछे' },
  'onboard.skip': { en: 'Skip tutorial', mr: 'ट्यूटोरियल वगळा', hi: 'ट्यूटोरियल छोड़ें' },

  // Notifications
  'notif.title': { en: 'Notifications', mr: 'सूचना', hi: 'सूचनाएँ' },
  'notif.empty': {
    en: 'No alerts, cautions, or errors right now.',
    mr: 'सध्या कोणतीही सूचना किंवा त्रुटी नाही.',
    hi: 'अभी कोई चेतावनी या त्रुटि नहीं है।',
  },
  'notif.doc_alerts': { en: 'Document validity alerts', mr: 'दस्तऐवज वैधता सूचना', hi: 'दस्तावेज़ वैधता सूचनाएँ' },
  'notif.system_alerts': { en: 'Cautions & errors', mr: 'इशारे आणि त्रुटी', hi: 'चेतावनियाँ और त्रुटियाँ' },
  'notif.clear_all': { en: 'Clear all', mr: 'सर्व साफ करा', hi: 'सभी साफ़ करें' },
  'notif.open_vault': { en: 'Open in Vault', mr: 'तिजोरीत पहा', hi: 'तिजोरी में खोलें' },
}

export default translations
