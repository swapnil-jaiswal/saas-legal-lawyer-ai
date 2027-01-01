// "Prepare scans for filing". Every key starts with "scans.". No line may promise that a court will accept the file.
import type { UiCatalogue } from '../signaturesNext'

export const scansWords: UiCatalogue = {
  // translator: check
  'scans.open': { en: 'Prepare scans for filing', hi: 'फाइलिंग के लिए स्कैन तैयार करें' },
  // translator: check
  'scans.intro': { en: 'Choose photos (JPG or PNG) or scanned PDFs. Everything is done in this browser: nothing is sent or stored and your own files are not changed.', hi: 'फ़ोटो (JPG या PNG) या स्कैन की हुई पीडीएफ चुनें। सब काम इसी ब्राउज़र में होता है: कुछ भी भेजा या सहेजा नहीं जाता और आपकी अपनी फ़ाइलें बदली नहीं जातीं।' },
  // translator: check
  'scans.not_kept': { en: 'The pages are not saved with the draft. Download the PDF before you close this or leave the draft.', hi: 'पृष्ठ मसौदे के साथ सहेजे नहीं जाते। इसे बंद करने या मसौदा छोड़ने से पहले पीडीएफ डाउनलोड करें।' },
  // translator: check
  'scans.add': { en: 'Add photos or PDFs', hi: 'फ़ोटो या पीडीएफ जोड़ें' },
  // translator: check
  'scans.reading': { en: 'Reading {name}', hi: '{name} पढ़ी जा रही है' },
  // translator: check
  'scans.refused.unsupported': { en: '{name} is not a JPG, a PNG or a PDF, so it was not added.', hi: '{name} JPG, PNG या पीडीएफ नहीं है, इसलिए जोड़ी नहीं गई।' },
  // translator: check
  'scans.refused.heic': { en: '{name} is an iPhone photo (HEIC), which this browser can’t read. Save it as JPG and add it again.', hi: '{name} आईफ़ोन की फ़ोटो (HEIC) है, जिसे यह ब्राउज़र नहीं पढ़ सकता। उसे JPG में सहेजकर फिर से जोड़ें।' },
  // translator: check
  'scans.refused.damaged': { en: '{name} could not be read, so it was not added. Scan it or save it again.', hi: '{name} पढ़ी नहीं जा सकी, इसलिए जोड़ी नहीं गई। उसे फिर से स्कैन करें या सहेजें।' },
  // translator: check
  'scans.refused.no_reader': { en: '{name} was not read, because the PDF reader could not be loaded. Check your connection and add it again.', hi: '{name} पढ़ी नहीं गई, क्योंकि पीडीएफ पढ़ने वाला हिस्सा लोड नहीं हो सका। अपना कनेक्शन जाँचें और उसे फिर से जोड़ें।' },
  // translator: check
  'scans.not_loaded': { en: 'This tool could not be loaded. Check your connection, save your work, reload the page and open it again.', hi: 'यह टूल लोड नहीं हो सका। अपना कनेक्शन जाँचें, अपना काम सहेजें, पेज दोबारा लोड करें और इसे फिर से खोलें।' },
  // translator: check
  'scans.refused.password': { en: '{name} is locked with a password. Save a copy without the password and add that.', hi: '{name} पासवर्ड से बंद है। बिना पासवर्ड की प्रति सहेजें और उसे जोड़ें।' },
  // translator: check
  'scans.refused.too_many_pages': { en: '{name} was not added, because this tool holds at most {max} pages at a time.', hi: '{name} जोड़ी नहीं गई, क्योंकि यह टूल एक बार में अधिकतम {max} पृष्ठ रखता है।' },
  // translator: check
  'scans.refused.too_large': { en: '{name} was not added, because the files would be more than {max} MB in all, too much for this device.', hi: '{name} जोड़ी नहीं गई, क्योंकि फ़ाइलें मिलकर {max} एमबी से अधिक हो जातीं, जो इस डिवाइस के लिए बहुत है।' },
  // translator: check
  'scans.pages': { en: 'Pages', hi: 'पृष्ठ' },
  // translator: check
  'scans.page': { en: 'Page {n}', hi: 'पृष्ठ {n}' },
  // translator: check
  'scans.page_from': { en: '{name}, page {n} of {total}', hi: '{name}, {total} में से पृष्ठ {n}' },
  // translator: check
  'scans.picture_alt': { en: 'Page {n} with your changes', hi: 'आपके बदलावों के साथ पृष्ठ {n}' },
  // translator: check
  'scans.picture_grey_alt': { en: 'Page {n} in grey with your changes', hi: 'धूसर में पृष्ठ {n}, आपके बदलावों के साथ' },
  // translator: check
  'scans.picture_bw_alt': { en: 'Page {n} in black and white with your changes', hi: 'काले और सफ़ेद में पृष्ठ {n}, आपके बदलावों के साथ' },
  // translator: check
  'scans.colour_page': { en: 'Colour: page {n}', hi: 'रंग: पृष्ठ {n}' },
  // translator: check
  'scans.colour_compare': { en: 'Black and white can lose pencil, stamps and light ink. Compare before you choose.', hi: 'काले और सफ़ेद में पेंसिल, मुहर और हल्की स्याही छूट सकती है। चुनने से पहले दोनों की तुलना करें।' },
  // translator: check
  'scans.kept_grey_warning': { en: 'Check faint print, stamps and signatures before you use black and white', hi: 'ब्लैक एंड व्हाइट चुनने से पहले हल्की छपाई, मुहर और हस्ताक्षर जाँच लें' },
  // translator: check
  'scans.all_bw': { en: 'All pages black and white', hi: 'सभी पृष्ठ काले और सफ़ेद करें' },
  // translator: check
  'scans.undo': { en: 'Undo', hi: 'वापस लें' },
  // translator: check
  'scans.colour_wait': { en: 'Wait until both pictures of the page are drawn, then choose.', hi: 'पृष्ठ के दोनों चित्र बन जाने तक रुकें, फिर चुनें।' },
  // translator: check
  'scans.all_colour_wait': { en: 'Wait until both pictures of every page are drawn, then choose for all.', hi: 'हर पृष्ठ के दोनों चित्र बन जाने तक रुकें, फिर सभी के लिए चुनें।' },
  // translator: check
  'scans.colour_changed': { en: 'Page {n} is now {colour}.', hi: 'पृष्ठ {n} अब {colour} है।' },
  // translator: check
  'scans.all_bw_done': { en: 'Every page is now black and white.', hi: 'अब हर पृष्ठ काला और सफ़ेद है।' },
  // translator: check
  'scans.undo_done': { en: 'Undo done: the colours you chose before are back.', hi: 'वापस लिया गया: पहले चुने हुए रंग फिर से हैं।' },
  // translator: check
  'scans.bw_warning': { en: 'Check faint print, stamps and signatures before you use black and white', hi: 'ब्लैक एंड व्हाइट चुनने से पहले हल्की छपाई, मुहर और हस्ताक्षर जाँच लें' },
  // translator: check
  'scans.enlarge': { en: 'See page {n} larger ({colour})', hi: 'पृष्ठ {n} बड़ा देखें ({colour})' },
  // translator: check
  'scans.picture_wait': { en: 'Drawing the page', hi: 'पृष्ठ बनाया जा रहा है' },
  // translator: check
  'scans.actual_size': { en: 'Actual size', hi: 'वास्तविक आकार' },
  // translator: check
  'scans.fit_width': { en: 'Fit to width', hi: 'चौड़ाई में फ़िट करें' },
  // translator: check
  'scans.picture_failed': { en: 'This page could not be shown.', hi: 'यह पृष्ठ दिखाया नहीं जा सका।' },
  // translator: check
  'scans.make_picture_wait': { en: 'Preparing the pictures: {n} of {total} pages are still to be drawn.', hi: 'चित्र तैयार हो रहे हैं: {total} में से {n} पृष्ठ अभी बनने हैं।' },
  // translator: check
  'scans.make_picture_failed': { en: 'Page {n} could not be shown. Choose Grey for that page or remove it, then make the PDF.', hi: 'पृष्ठ {n} दिखाया नहीं जा सका। उस पृष्ठ के लिए धूसर चुनें या उसे हटाएँ, फिर पीडीएफ बनाएँ।' },
  // translator: check
  'scans.make_picture_failed_grey': { en: 'Page {n} could not be shown. Try again or remove that page, then make the PDF.', hi: 'पृष्ठ {n} दिखाया नहीं जा सका। फिर कोशिश करें या वह पृष्ठ हटाएँ, फिर पीडीएफ बनाएँ।' },
  // translator: check
  'scans.other_failed_bw': { en: 'The black and white picture of this page could not be made. Try again, or keep Grey.', hi: 'इस पृष्ठ का काला और सफ़ेद चित्र नहीं बन सका। फिर कोशिश करें या धूसर ही रखें।' },
  // translator: check
  'scans.other_failed_grey': { en: 'The grey picture of this page could not be made. Try again, or keep Black and white.', hi: 'इस पृष्ठ का धूसर चित्र नहीं बन सका। फिर कोशिश करें या काला और सफ़ेद ही रखें।' },
  // translator: check
  'scans.retry_other_bw': { en: 'Try again: black and white picture of page {n}', hi: 'फिर कोशिश करें: पृष्ठ {n} का काला और सफ़ेद चित्र' },
  // translator: check
  'scans.retry_other_grey': { en: 'Try again: grey picture of page {n}', hi: 'फिर कोशिश करें: पृष्ठ {n} का धूसर चित्र' },
  // translator: check
  'scans.retry_picture': { en: 'Try again', hi: 'फिर कोशिश करें' },
  // translator: check
  'scans.turn_left': { en: 'Turn left', hi: 'बाएँ घुमाएँ' },
  // translator: check
  'scans.turn_right': { en: 'Turn right', hi: 'दाएँ घुमाएँ' },
  // translator: check
  'scans.earlier': { en: 'Move earlier', hi: 'पहले ले जाएँ' },
  // translator: check
  'scans.later': { en: 'Move later', hi: 'बाद में ले जाएँ' },
  // translator: check
  'scans.remove': { en: 'Remove', hi: 'हटाएँ' },
  // translator: check
  'scans.on_page': { en: '{action}: page {n}', hi: '{action}: पृष्ठ {n}' },
  // translator: check
  'scans.removed': { en: 'Page {n} was removed.', hi: 'पृष्ठ {n} हटाया गया।' },
  // translator: check
  'scans.put_back': { en: 'Put it back', hi: 'वापस रखें' },
  // translator: check
  'scans.put_back_done': { en: 'The page was put back.', hi: 'पृष्ठ वापस रखा गया।' },
  // translator: check
  'scans.moved': { en: 'The page is now page {n}.', hi: 'यह पृष्ठ अब पृष्ठ {n} है।' },
  // translator: check
  'scans.trim': { en: 'Straighten and cut edges', hi: 'सीधा करें और किनारे काटें' },
  // translator: check
  'scans.tilt': { en: 'Straighten (degrees)', hi: 'सीधा करें (डिग्री)' },
  // translator: check
  'scans.cut_top': { en: 'Cut from the top (%)', hi: 'ऊपर से काटें (%)' },
  // translator: check
  'scans.cut_right': { en: 'Cut from the right (%)', hi: 'दाईं ओर से काटें (%)' },
  // translator: check
  'scans.cut_bottom': { en: 'Cut from the bottom (%)', hi: 'नीचे से काटें (%)' },
  // translator: check
  'scans.cut_left': { en: 'Cut from the left (%)', hi: 'बाईं ओर से काटें (%)' },
  // translator: check
  'scans.trim_reset': { en: 'Undo straightening and cuts', hi: 'सीधा करना और कटाई वापस लें' },
  // translator: check
  'scans.settings': { en: 'The finished PDF', hi: 'तैयार पीडीएफ' },
  // translator: check
  'scans.colour': { en: 'Colour', hi: 'रंग' },
  // translator: check
  'scans.colour_bw': { en: 'Black and white', hi: 'काला और सफ़ेद' },
  // translator: check
  'scans.colour_grey': { en: 'Grey', hi: 'धूसर' },
  // translator: check
  'scans.paper': { en: 'Paper', hi: 'काग़ज़' },
  // translator: check
  'scans.paper_legal': { en: 'Legal', hi: 'लीगल' },
  // translator: check
  'scans.paper_a4': { en: 'A4 paper', hi: 'A4 काग़ज़' },
  // translator: check
  'scans.limit': { en: 'Size limit in MB (optional)', hi: 'आकार की सीमा, एमबी में (वैकल्पिक)' },
  // translator: check
  'scans.limit_help': { en: 'Limits differ from court to court. Ask your court’s e-filing counter and type its limit here.', hi: 'सीमा हर न्यायालय में अलग होती है। अपने न्यायालय के ई फाइलिंग काउंटर से पूछें और उसकी सीमा यहाँ लिखें।' },
  // translator: check
  'scans.limit_bad': { en: 'Type a number from {min} to {max}, or leave the box empty.', hi: '{min} से {max} तक की संख्या लिखें या बॉक्स खाली छोड़ें।' },
  // translator: check
  'scans.make': { en: 'Make the PDF', hi: 'पीडीएफ बनाएँ' },
  // translator: check
  'scans.making': { en: 'Making page {n} of {total}', hi: '{total} में से पृष्ठ {n} बनाया जा रहा है' },
  // translator: check
  'scans.cancel': { en: 'Stop', hi: 'रोकें' },
  // translator: check
  'scans.cancelled': { en: 'Stopped. No PDF was made and your pages are still here.', hi: 'रोक दिया गया। कोई पीडीएफ नहीं बनी और आपके पृष्ठ यहीं हैं।' },
  // translator: check
  'scans.failed': { en: 'Page {n} could not be made, so no PDF was made. Remove that page or scan it again.', hi: 'पृष्ठ {n} बनाया नहीं जा सका, इसलिए पीडीएफ नहीं बनी। वह पृष्ठ हटाएँ या उसे फिर से स्कैन करें।' },
  // translator: check
  'scans.failed_whole': { en: 'The PDF could not be made. Close other tabs or use fewer pages and try again.', hi: 'पीडीएफ नहीं बनाई जा सकी। दूसरे टैब बंद करें या कम पृष्ठ लें और फिर कोशिश करें।' },
  // translator: check
  'scans.ready': { en: 'Your PDF is ready: {pages} pages, {size} MB.', hi: 'आपकी पीडीएफ तैयार है: {pages} पृष्ठ, {size} एमबी।' },
  // translator: check
  'scans.ready_one': { en: 'Your PDF is ready: 1 page, {size} MB.', hi: 'आपकी पीडीएफ तैयार है: 1 पृष्ठ, {size} एमबी।' },
  // translator: check
  'scans.changed': { en: 'The pages or settings have changed. Make the PDF again.', hi: 'पृष्ठ या सेटिंग बदल गई हैं। पीडीएफ फिर से बनाएँ।' },
  // translator: check
  'scans.download': { en: 'Download the PDF', hi: 'पीडीएफ डाउनलोड करें' },
  // translator: check
  'scans.met': { en: 'Met', hi: 'पूरा' },
  // translator: check
  'scans.not_met': { en: 'Not met', hi: 'पूरा नहीं' },
  // translator: check
  'scans.note': { en: 'Note', hi: 'ध्यान दें' },
  // translator: check
  'scans.close': { en: 'Close', hi: 'बंद करें' },
  // translator: check
  'scans.close_ask': { en: 'The scans you prepared are not saved yet.', hi: 'आपके तैयार किए हुए स्कैन अभी सहेजे नहीं गए हैं।' },
  // translator: check
  'scans.close_yes': { en: 'Close and lose them', hi: 'बंद करें और इन्हें छोड़ दें' },
  // translator: check
  'scans.close_no': { en: 'Stay here', hi: 'यहीं रहें' },
  // translator: check
  'scans.report.size_under': { en: '{size} MB, within your {limit} MB limit.', hi: '{size} एमबी, आपकी {limit} एमबी की सीमा के भीतर।' },
  // translator: check
  'scans.report.size_over': { en: '{size} MB, over your {limit} MB limit. Choose black and white or make two PDFs with fewer pages in each.', hi: '{size} एमबी, आपकी {limit} एमबी की सीमा से अधिक। काला और सफ़ेद चुनें या कम पृष्ठों वाली दो पीडीएफ बनाएँ।' },
  // translator: check
  'scans.report.size_over_bw': { en: '{size} MB, over your {limit} MB limit. Make two PDFs with fewer pages in each.', hi: '{size} एमबी, आपकी {limit} एमबी की सीमा से अधिक। कम पृष्ठों वाली दो पीडीएफ बनाएँ।' },
  // translator: check
  'scans.report.size_over_lowered': { en: '{size} MB, over your {limit} MB limit. To try to fit, the pictures were already saved at lower quality. Choose black and white or make two PDFs with fewer pages in each. Black and white can lose pencil, stamps and light ink, so compare each page first.', hi: '{size} एमबी, आपकी {limit} एमबी की सीमा से अधिक। सीमा में लाने के लिए चित्र पहले ही कम गुणवत्ता में सहेजे जा चुके हैं। काला और सफ़ेद चुनें या कम पृष्ठों वाली दो पीडीएफ बनाएँ। काले और सफ़ेद में पेंसिल, मुहर और हल्की स्याही छूट सकती है, इसलिए पहले हर पृष्ठ की तुलना करें।' },
  // translator: check
  'scans.report.quality_page': { en: 'To fit your size limit, the picture of page {pages} was saved at lower quality. Look at it in the PDF before filing.', hi: 'आकार की सीमा में लाने के लिए पृष्ठ {pages} का चित्र कम गुणवत्ता में सहेजा गया। दाख़िल करने से पहले उसे पीडीएफ में देख लें।' },
  // translator: check
  'scans.report.quality_pages': { en: 'To fit your size limit, the pictures of pages {pages} were saved at lower quality. Look at them in the PDF before filing.', hi: 'आकार की सीमा में लाने के लिए पृष्ठों {pages} के चित्र कम गुणवत्ता में सहेजे गए। दाख़िल करने से पहले उन्हें पीडीएफ में देख लें।' },
  // translator: check
  'scans.report.size_no_limit': { en: '{size} MB. You gave no size limit, so this was not checked.', hi: '{size} एमबी। आपने आकार की सीमा नहीं दी, इसलिए इसकी जाँच नहीं हुई।' },
  // translator: check
  'scans.report.dpi_ok': { en: 'Every page is likely 300 dpi or close to it.', hi: 'हर पृष्ठ संभवतः 300 dpi या उसके क़रीब है।' },
  // translator: check
  'scans.report.low_page': { en: 'Page {pages} is likely under 300 dpi. Scan it again if you can.', hi: 'पृष्ठ {pages} संभवतः 300 dpi से कम है। हो सके तो उसे फिर से स्कैन करें।' },
  // translator: check
  'scans.report.low_pages': { en: 'Pages {pages} are likely under 300 dpi. Scan them again if you can.', hi: 'पृष्ठ {pages} संभवतः 300 dpi से कम हैं। हो सके तो उन्हें फिर से स्कैन करें।' },
  // translator: check
  'scans.report.dpi_unknown_page': { en: 'The dpi of page {pages} is not known. Look at that page yourself.', hi: 'पृष्ठ {pages} का dpi ज्ञात नहीं है। वह पृष्ठ स्वयं देख लें।' },
  // translator: check
  'scans.report.dpi_unknown_pages': { en: 'The dpi of pages {pages} is not known. Look at those pages yourself.', hi: 'पृष्ठ {pages} का dpi ज्ञात नहीं है। वे पृष्ठ स्वयं देख लें।' },
  // translator: check
  'scans.report.colour_bw': { en: 'The pages are black and white.', hi: 'पृष्ठ काले और सफ़ेद हैं।' },
  // translator: check
  'scans.report.colour_grey': { en: 'The pages are grey. Some courts ask for black and white.', hi: 'पृष्ठ धूसर हैं। कुछ न्यायालय काला और सफ़ेद माँगते हैं।' },
  // translator: check
  'scans.report.paper_legal': { en: 'The paper is Legal.', hi: 'काग़ज़ लीगल है।' },
  // translator: check
  'scans.report.paper_a4': { en: 'The paper is A4.', hi: 'काग़ज़ A4 है।' },
  // translator: check
  'scans.report.typed_page': { en: 'Page {pages} had text that could be searched and is now a picture, so its words can’t be searched. If the court wants searchable text, file the original of that page.', hi: 'पृष्ठ {pages} में खोजने योग्य पाठ था और अब वह चित्र है, इसलिए उसके शब्द खोजे नहीं जा सकते। यदि न्यायालय ऐसा पाठ माँगे, तो उस पृष्ठ की मूल फ़ाइल दाख़िल करें।' },
  // translator: check
  'scans.report.typed_pages': { en: 'Pages {pages} had text that could be searched and are now pictures, so their words can’t be searched. If the court wants searchable text, file the originals of those pages.', hi: 'पृष्ठ {pages} में खोजने योग्य पाठ था और अब वे चित्र हैं, इसलिए उनके शब्द खोजे नहीं जा सकते। यदि न्यायालय ऐसा पाठ माँगे, तो उन पृष्ठों की मूल फ़ाइल दाख़िल करें।' },
  // translator: check
  'scans.report.note_page': { en: 'Page {pages} has a sticky note attached, which is not drawn in the PDF. Read it in the original file.', hi: 'पृष्ठ {pages} पर एक चिपकी हुई टिप्पणी (स्टिकी नोट) लगी है, जो पीडीएफ में नहीं छपती। उसे मूल फ़ाइल में पढ़ें।' },
  // translator: check
  'scans.report.note_pages': { en: 'Pages {pages} have sticky notes attached, which are not drawn in the PDF. Read them in the original file.', hi: 'पृष्ठ {pages} पर चिपकी हुई टिप्पणियाँ (स्टिकी नोट) लगी हैं, जो पीडीएफ में नहीं छपतीं। उन्हें मूल फ़ाइल में पढ़ें।' },
  // translator: check
  'scans.report.field_page': { en: 'Page {pages} has a filled form field with no stored appearance, so its value is not drawn in the PDF. Open the original file to see it.', hi: 'पृष्ठ {pages} पर एक भरा हुआ फ़ॉर्म खाना है जिसका कोई संग्रहीत रूप नहीं है, इसलिए उसका मान पीडीएफ में नहीं छपता। उसे देखने के लिए मूल फ़ाइल खोलें।' },
  // translator: check
  'scans.report.field_pages': { en: 'Pages {pages} have filled form fields with no stored appearance, so their values are not drawn in the PDF. Open the original file to see them.', hi: 'पृष्ठ {pages} पर भरे हुए फ़ॉर्म खाने हैं जिनका कोई संग्रहीत रूप नहीं है, इसलिए उनके मान पीडीएफ में नहीं छपते। उन्हें देखने के लिए मूल फ़ाइल खोलें।' },
  // translator: check
  'scans.report.colour_mixed': { en: 'Some pages are grey and some are black and white. Some courts ask for black and white throughout.', hi: 'कुछ पृष्ठ धूसर हैं और कुछ काले और सफ़ेद। कुछ न्यायालय सभी पृष्ठ काले और सफ़ेद माँगते हैं।' },
  // translator: check
  'scans.report.not_searchable': { en: 'This PDF is made of pictures. Its text can’t be searched and it is not a PDF/A file.', hi: 'यह पीडीएफ चित्रों से बनी है। इसका पाठ खोजा नहीं जा सकता और यह PDF/A फ़ाइल नहीं है।' },
  // translator: check
  'scans.report.bookmarks': { en: 'It has no bookmarks and no page numbers. “One PDF for e-filing” can add them when you join it with the draft.', hi: 'इसमें बुकमार्क और पृष्ठ संख्या नहीं है। मसौदे के साथ जोड़ते समय “ई फाइलिंग के लिए एक पीडीएफ” उन्हें जोड़ सकता है।' },
  // translator: check
  'scans.report.check_rule': { en: 'Arzi doesn’t know your court’s present rule. Check it before you file.', hi: 'अर्ज़ी को आपके न्यायालय का वर्तमान नियम ज्ञात नहीं है। दाख़िल करने से पहले उसे जाँच लें।' },
}