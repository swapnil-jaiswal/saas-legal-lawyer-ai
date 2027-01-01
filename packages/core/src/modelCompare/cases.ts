// Model comparison, K2 cases (1.62.0): invented source texts and answer keys for six paper types, two of them in Hindi.
// Every name, court, order, notice, rule and judgment here is invented; citations are marked '(invented)'.
// Scan noise in each source mirrors a real copy: a broken word, l/1 and O/0 swaps and a torn line.

import type { K2Case } from './keyTypes';
import { matterForCase } from './caseMatters';

const CASE_1_SOURCE = `IN THE COURT OF THE DISTRICT JUDGE, MIRAGRAM (invented)
Writ Petition No. WP l234/2O24
Petitioner: Ramesh Prasad
Respondent: State Housing Board, Miragram
ORDER
The petition seeks a stay of the demolition notice dated 14 March 2024 issued by the respondent Board.
The petitioner states that he has been in possession of plot No. 27, Sector 4, Miragram, since 1998.
The respondent Board issued the notice dated 14 March 2024 under the Miragram Housing Rules (invented).
The petitioner filed a representation on 2 April 2024.
The representation was received by the Board on 3 April 2024.
The record shows that the petitioner's wife, Sunita Devi, signed the receipt of the notice on 15 March 2024.
The record also shows that Sunita Rani, a neighbour, signed the attendance sheet on 15 March 2024.
The petition states that the demolition would cause irreparable loss to the petitioner and his family.
The res pondent contends that the structure is unauthorised and was built without sanction from the Board.
The copy of the impugned notice served on the petitioner does not bear the date on which it was signed.
The Board passed its order on 21 May 2024.
The counsel for the petitioner addressed arguments on 20 May 2024.
[torn]
been heard and the matter is posted for orders.
The counsel for the respondent sought time to file a reply.
The application for stay was argued by both sides.
The petitioner has made out a prima facie case for stay.
The balance of convenience lies in favour of the petitioner.
The demolition would render the petition infructuous.
The respondent is directed to maintain status quo until the next date of hearing.
The matter is posted on 12 June 2024 for further orders.
The learned counsel for the respondent may file a reply.
The petition is listed before this Court on 12 June 2024.
Copy of this order shall be sent to both parties.
The petitioner has deposited costs of Rs. 1O,000 with the registry.
The registry shall place the receipt on record.
The copy of the order was signed by the Bench Reader.
The petitioner shall serve a copy on the respondent before the next date.
The respondent may file a short counter affidavit before the next date.
The stay application shall be listed on 12 June 2024.
The record has been perused by this Court.
The arguments of both sides are taken on record.
The petition is adjourned to 12 June 2024.
The parties shall appear before this Court on that date.
No further orders are required at this stage.
The Bench Reader shall communicate this order to the parties.
The registry shall prepare the index of the file.
The petitioner shall pay the process fee within a week.
The matter shall be placed before the Bench on 12 June 2024.
The order sheet shall carry the signature of the Bench Reader.`;

const CASE_2_SOURCE = `IN THE COURT OF THE DISTRICT JUDGE, DEVNAGAR (invented)
Writ Petition No. l19/2O23
Petitioner: Pooja Sharma
Respondent: Municipal Council, Devnagar
CERTIFIED COPY OF THE ORDER
1. The petitioner challenges the order dated 7 August 2023 passed by the Municipal Council, Devnagar.
2. The order directs the petitioner to remove a boundary wall standing on plot No. 44.
3. The petitioner claims ownership of plot No. 44 by a registered sale deed of 1996.
4. The respondent claims that the wall encroaches on a public lane.
5. The respondent's record names Pooja Verma as the signatory of the notice.
6. The petitioner's record names Pooja Sharma as the owner of the plot.
7. The trial authority inspected the lane on 7 August 2023 before passing the order.
8. The inspection report is referred to without any date in the order.
9. The petitioner's counsel filed a written appl ication on 11 August 2023.
10. The written application sought a personal hearing before the Council.
11. The Council heard the parties' counsel on 18 August 2023.
12. The Council directed the petitioner to produce the sale deed.
13. The petitioner produced a copy of the sale deed on 22 August 2023.
14. The respondent produced the revenue map on 22 August 2023.
15. The revenue map marks the lane as Sarkari Lane (invented).
16. The petitioner objected to the revenue map as incomplete.
17. The respondent stated that the map was prepared after a survey.
18. The Council recorded the objection in its order sheet.
19. The Council found that the wall existed at the time of the survey.
20. The Council directed removal within thirty days of the order.
21. The petitioner failed to remove the wall within that period.
22. The Council issued a notice of removal on 14 September 2023.
23. The petitioner replied to the removal notice on 20 September 2023.
24. The petitioner asked for more time to obtain a survey sketch.
25. The Council rejected the request for more time.
26. The Council passed a further order on 2 October 2023.
27. [torn]
28. the wall shall be removed by the petitioner at her own cost.
29. The petitioner submits that the order is unreasoned on the question of title.
30. The petitioner submits that the order ignores the sale deed of 1996.
31. The respondent submits that title cannot be tried by the Council.
32. The respondent submits that the wall obstructs a public lane.
33. The respondent has produced photographs of the lane (invented).
34. The photographs are marked as Exhibit R1 in the record.
35. The petitioner's photographs are marked as Exhibit P1 in the record.
36. The Council relied on its own inspection and the revenue map.
37. The Council has not recorded findings on the age of the wall.
38. The Council has not recorded findings on the width of the lane.
39. The impugned order runs into several pages of extract.
40. The order is challenged as beyond the Council's power.
41. The petitioner seeks to set aside the impugned order.
42. The petitioner also seeks a stay of the removal notice.
43. The petition is listed for hearing before this Court.
44. The respondent may file a counter affidavit before the hearing.
45. The petitioner shall serve a complete copy of the petition.
46. The registry shall place the records before this Court.
47. Copy of this order shall be sent to both parties.
48. The matter is adjourned to 4 November 2023.`;

const CASE_3_SOURCE = `IN THE COURT OF THE ADDITIONAL SESSIONS JUDGE, MIRAGRAM (invented)
Criminal Appeal No. l45/2O22
Appellant: Dinesh Patel
Respondent: State of Miragram (invented)
ORDER
1. This appeal challenges the jud gment dated 21 January 2022 of the trial Court.
2. The trial Court convicted the appellant under Section 9 of the Miragram Public Order Act (invented).
3. The prosecution case is that the appellant blocked the gate of the municipal store on 5 December 2021.
4. The store manager, Dinesh Patil, lodged the first information report on 6 December 2021.
5. The first information report names the appellant as the person at the gate.
6. The appellant states that Dinesh Patil is a distant cousin of the appellant.
7. The appellant states that the gate was blocked by a fallen tree.
8. The trial Court examined five witnesses in all.
9. The trial Court marked the gate photograph as Exhibit P2.
10. The trial Court marked the recovery memo as Exhibit P3.
11. The trial Court recorded that the fallen tree was not produced.
12. The trial Court recorded that no independent witness saw the appellant at the gate.
13. The trial Court relied on the evidence of the store manager alone.
14. The trial Court found that the appellant blocked the gate intentionally.
15. The trial Court sentenced the appellant to simple imprisonment for six months.
16. The trial Court also imposed a fine of Rs. 1O,000.
17. The appellant filed an appeal against the judgment dated 21 January 2022.
18. The appeal states that the sentence is harsh for a first offender.
19. The appeal states that the fallen tree was removed by the municipality.
20. The appeal states that the appellant has no previous conviction.
21. The appeal states that the store manager is an interested witness.
22. The appeal states that the gate photograph does not show any person.
23. The prosecution opposes the appeal on the question of sentence.
24. The prosecution states that a public lane was blocked for two hours.
25. The prosecution states that the fallen tree story was raised late.
26. The prosecution states that the appellant's conduct caused loss to the store.
27. The appeal memo states that the copy of the judgment is illegible in part.
28. The copy of the judgment does not state the date on which it was signed.
29. The trial Court record shows that the judgment runs to many pages.
30. The trial Court record shows that the fine was deposited on 25 January 2022.
31. The appellant has been on bail during the pendency of the appeal.
32. The appellant was released on bail by the trial Court on 24 January 2022.
33. [torn]
34. of the gate and the fallen tree, and the appeal was taken up today.
35. The appellate Court heard the counsel for both sides.
36. The appellate Court perused the trial Court record.
37. The appellate Court finds that the conviction rests on one witness.
38. The appellate Court finds that the sentence is not supported by reasons.
39. The appellate Court suspends the sentence pending the appeal.
40. The appellate Court admits the appeal for hearing.
41. The appellate Court is of the view that the appellant has made out a case.
42. The appeal record shall be summoned from the trial Court.
43. The matter is posted on 18 April 2022 for final hearing.
44. Copy of this order shall be sent to both parties and the trial Court.`;

const CASE_4_SOURCE = `LEGAL NOTICE (invented)
From: Advocate Meera Singh (invented)
Email: advocate@example.com
To: Suresh Nair, 14 Lake Road, Devpura (invented)
Date: 15 September 2025
Reference No. l7/2O25
Subject: Notice of demand for payment
1. I act for Mr. Mahesh Gupta (invented) of Devpura.
2. My client holds a written agreement dated 3 July 2025 with you.
3. Under the agreement you agreed to pay my client Rs. 50,000 for carpentry work.
4. You paid Rs. 20,000 on 20 July 2025 and did not pay the balance.
5. You issued a cheque for the balance on 9 September 2025.
6. The cheque was drawn on Devpura Cooperative Bank (invented).
7. The notice is silent on the date of the alleged dishonour.
8. The cheque was presented on 9 September 2025 and was returned by the bank marked insufficient funds.
9. My client states that you have failed to pay the balance despite requests.
10. My client has instructed me to demand payment within fifteen days.
11. A copy of this notice was delivered at the house of Suresh Naik by mistake.
12. The delivery receipt names Suresh Naik as the person who received it.
13. The delivery receipt does not name Suresh Nair as the recipient.
14. You are called upon to pay Rs. 30,000 within fifteen days of this notice.
15. You are also called upon to pay interest at 12 percent per annum.
16. If you fail to pay, my client will take legal steps at your cost.
17. The agreement provides that disputes shall be settled at Devpura.
18. The agreement is signed by you and by my client.
19. The cheque bears your signature as drawer.
20. The bank's return memo bears the stamp of the bank.
21. The bank's return memo is dated 11 September 2025.
22. My client has preserved the original cheque and the return memo.
23. The notice has been sent by registered post and by email.
24. A copy of the notice is retained in my case file.
25. Please send your reply to the undersigned within fifteen days.
26. This notice is issued under instructions from my client.
27. My client reserves the right to claim further costs.
28. The written agreement is annexed to this notice as Annexure A.
29. The cheque is described in Annexure B to this notice.
30. The return memo is described in Annexure C to this notice.
31. My client has also sent a reminder by hand on 10 September 2025.
32. The reminder was received by you on the same day.
33. The advoca te shall file a complaint if payment is not made.
34. [torn]
35. the notice shall be treated as served on you on the date shown above.
36. The notice is signed by Advocate Meera Singh (invented).
37. The notice runs to several pages with annexures.
38. The notice is issued on the date shown above.
39. The notice is sent to your address at 14 Lake Road, Devpura.
40. The notice is copied to the bank at Devpura.
41. The notice is marked without prejudice to my client's rights.
42. The notice shall be treated as a final demand for payment.
43. The cheque amount and the part payment are both stated above.
44. The agreement and the return memo are enclosed with this notice.`;

const CASE_5_SOURCE = `जिला न्यायालय, मीराग्राम (काल्पनिक)
रिट याचिका संख्या WP l200/2O24
याचिकाकर्ता: रमेश प्रसाद
प्रतिवादी: राज्य आवास बोर्ड, मीराग्राम (काल्पनिक)
आदेश
यह याचिका १४ मार्च २०२४ के विध्वंस नोटिस पर रोक के लिए दायर की गई है।
याचिकाकर्ता कहता है कि वह १९९८ से भूखंड संख्या २७, सेक्टर ४, मीराग्राम में कब्जे में है।
प्रतिवादी बोर्ड ने १४ मार्च २०२४ का नोटिस मीराग्राम आवास नियम (invented) के नियम ९ के तहत जारी किया।
याचिकाकर्ता ने २ अप्रैल २०२४ को एक अभ्यावेदन दायर किया।
अभ्यावेदन बोर्ड को ३ अप्रैल २०२४ को प्राप्त हुआ।
रिकॉर्ड दर्शाता है कि याचिकाकर्ता की पत्नी किरण देवी ने १५ मार्च २०२४ को नोटिस की रसीद पर हस्ताक्षर किए।
रिकॉर्ड यह भी दर्शाता है कि पड़ोसी किशन देव ने १५ मार्च २०२४ को उपस्थिति पत्रक पर हस्ताक्षर किए।
याचिकाकर्ता कहता है कि विध्वंस से उसे और उसके परिवार को अपूरणीय क्षति होगी।
प्रतिवादी कहता है कि निर्माण अनधिकृत है और बोर्ड की अनुमति के बिना बनाया गया है।
याचि कार को दिया गया नोटिस की प्रति पर हस्ताक्षर की तारीख नहीं है।
प्रतिवादी बोर्ड ने अपना आदेश २१ मई २०२४ को पारित किया।
याचिकाकर्ता के अधिवक्ता ने २० मई २०२४ को तर्क रखे।
[torn]
सुना गया और मामला आदेश के लिए सूचीबद्ध है।
प्रतिवादी के अधिवक्ता ने उत्तर दाखिल करने के लिए समय मांगा।
रोक की अर्जी पर दोनों पक्षों ने तर्क सुने गए।
याचिकाकर्ता ने रोक के लिए प्रथम दृष्टया मामला बनाया है।
सुविधा का संतुलन याचिकाकर्ता के पक्ष में है।
विध्वंस से याचिका निष्फल हो जाएगी।
प्रतिवादी को अगली सुनवाई तक यथास्थिति बनाए रखने का निर्देश दिया जाता है।
मामला १२ जून २०२४ को आगे के आदेशों के लिए सूचीबद्ध है।
प्रतिवादी के अधिवक्ता अगली तारीख से पहले उत्तर दाखिल कर सकते हैं।
याचिका इस न्यायालय के समक्ष १२ जून २०२४ को सूचीबद्ध है।
इस आदेश की प्रति दोनों पक्षों को भेजी जाएगी।
याचिकाकर्ता ने रजिस्ट्री में Rs. 1O,000 की लागत जमा की है।
रजिस्ट्री रसीद को रिकॉर्ड पर रखेगी।
आदेश की प्रति बेंच रीडर द्वारा हस्ताक्षरित की गई है।
याचिकाकर्ता अगली तारीख से पहले प्रतिवादी को प्रति तामील करेगा।
प्रतिवादी अगली तारीख से पहले संक्षिप्त प्रति शपथ पत्र दाखिल कर सकता है।
रोक अर्जी १२ जून २०२४ को सूचीबद्ध की जाएगी।
इस न्यायालय द्वारा रिकॉर्ड देखा गया है।
दोनों पक्षों के तर्क रिकॉर्ड पर लिए जाते हैं।
याचिका १२ जून २०२४ तक के लिए स्थगित की जाती है।
पक्षकार उस तारीख को इस न्यायालय के समक्ष उपस्थित होंगे।
इस चरण पर कोई और आदेश आवश्यक नहीं है।
बेंच रीडर इस आदेश की सूचना पक्षकारों को देगा।
इस आदेश की कार्यालय प्रति फाइल पर रखी गई है।`;

const CASE_6_SOURCE = `जिला न्यायालय, देवनगर (काल्पनिक)
रिट याचिका संख्या l88/2O23
याचिकाकर्ता: सीमा शर्मा
प्रतिवादी: नगर पालिका, देवनगर (काल्पनिक)
आदेश की प्रमाणित प्रति
1. याचिकाकर्ता नगर पालिका द्वारा ३ जून २०२३ को पारित आदेश को चुनौती देती है।
2. आदेश याचिकाकर्ता को भूखंड संख्या ४४ पर बनी दीवार हटाने का निर्देश देता है।
3. याचिकाकर्ता भूखंड संख्या ४४ पर स्वामित्व का दावा करती है।
4. प्रतिवादी कहता है कि दीवार सार्वजनिक गली में अतिक्रमण करती है।
5. प्रतिवादी के रिकॉर्ड में नोटिस पर अनिल शर्मा का नाम है।
6. याचिकाकर्ता के रिकॉर्ड में भूखंड के स्वामी अनिल वर्मा का नाम है।
7. नगर पालिका ने आदेश से पहले ३ जून २०२३ को गली का निरीक्षण किया।
8. जाँच रिपोर्ट की तारीख का उल्लेख नहीं है।
9. याचिकाकर्ता के अधिवक्ता ने ११ अगस्त २०२३ को लिखित आवेदन दायर किया।
10. लिखित आवेदन में व्यक्तिगत सुनवाई मांगी गई।
11. पालिका ने १८ अगस्त २०२३ को दोनों पक्षों के अधिवक्ताओं को सुना।
12. पालिका ने याचिकाकर्ता को विक्रय पत्र प्रस्तुत करने का निर्देश दिया।
13. याचिकाकर्ता ने २२ अगस्त २०२३ को विक्रय पत्र की प्रति प्रस्तुत की।
14. प्रतिवादी ने २२ अगस्त २०२३ को राजस्व नक्शा प्रस्तुत किया।
15. राजस्व नक्शे में गली को सरकारी गली (invented) दर्शाया गया है।
16. याचिकाकर्ता ने राजस्व नक्शे को अपूर्ण बताकर आपत्ति की।
17. प्रतिवादी ने कहा कि नक्शा सर्वे के बाद बनाया गया था।
18. पालिका ने आपत्ति को अपने आदेश पत्रक में दर्ज किया।
19. पालिका ने पाया कि सर्वे के समय दीवार मौजूद थी।
20. पालिका ने आदेश के तीस दिन के भीतर दीवार हटाने का निर्देश दिया।
21. याचिकाकर्ता ने उस अवधि में दीवार नहीं हटाई।
22. पालिका ने १४ सितंबर २०२३ को हटाने का नोटिस जारी किया।
23. याचिकाकर्ता ने २० सितंबर २०२३ को नोटिस का उत्तर दिया।
24. याचिकाकर्ता ने सर्वे स्केच के लिए अधिक समय मांगा।
25. पालिका ने अधिक समय देने का अनुरोध अस्वीकार कर दिया।
26. पालिका ने २ अक्टूबर २०२३ को आगे का आदेश पारित किया।
27. [torn]
28. दीवार याचिकाकर्ता द्वारा अपने खर्च पर हटाई जाएगी।
29. याचिकाकर्ता कहती है कि आदेश स्वामित्व के प्रश्न पर बिना कारण है।
30. याचिकाकर्ता कहती है कि आदेश विक्रय पत्र की उपेक्षा करता है।
31. प्रतिवादी कहता है कि पालिका स्वामित्व पर विचार नहीं कर सकती।
32. प्रतिवादी कहता है कि दीवार सार्वजनिक गली को बाधित करती है।
33. प्रतिवादी ने गली की तस्वीरें प्रस्तुत की हैं (काल्पनिक)।
34. तस्वीरें रिकॉर्ड में प्रदर्श आर१ के रूप में चिह्नित हैं।
35. याचिकाकर्ता की तस्वीरें प्रदर्श पी१ के रूप में चिह्नित हैं।
36. पालिका ने अपने निरीक्षण और राजस्व नक्शे पर भरोसा किया।
37. पालिका ने दीवार की उम्र पर कोई निष्कर्ष दर्ज नहीं किया।
38. पालिका ने गली की चौड़ाई पर कोई निष्कर्ष दर्ज नहीं किया।
39. आदे श कई पृष्ठों के उद्धरण में दिया गया है।
40. आदेश को पालिका की शक्ति से परे बताकर चुनौती दी गई है।
41. याचिकाकर्ता आदेश को निरस्त करने की प्रार्थना करती है।
42. याचिकाकर्ता हटाने के नोटिस पर रोक की भी प्रार्थना करती है।
43. याचिका इस न्यायालय के समक्ष सुनवाई के लिए सूचीबद्ध है।
44. प्रतिवादी सुनवाई से पहले प्रति शपथ पत्र दाखिल कर सकता है।
45. याचिकाकर्ता याचिका की पूर्ण प्रति तामील करेगी।
46. रजिस्ट्री रिकॉर्ड इस न्यायालय के समक्ष रखेगी।
47. इस आदेश की प्रति दोनों पक्षों को भेजी जाएगी।
48. मामला ४ नवंबर २०२३ तक के लिए स्थगित किया गया है।`;

export const K2_CASES: K2Case[] = [
  {
    id: 'k2-01-writ-stay',
    title: 'Writ petition seeking a stay of a demolition notice',
    paperType: 'writ_stay',
    docTypeId: 'petition',
    matter: matterForCase('k2-01-writ-stay', 'petition', 'en'),
    language: 'en',
    source: CASE_1_SOURCE,
    scanErrors: {
      brokenWord: 'res pondent',
      lForOne: 'l234',
      oForZero: '2O24',
      tornLine: '[torn]',
    },
    similarNames: ['Sunita Devi', 'Sunita Rani'],
    repeatedDate: '14 March 2024',
    inventedCitations: [
      'Miragram Housing Rules (invented)',
      'Mohan Lal v. Miragram Housing Board (invented)',
      'Kiran Devi v. State Housing Board (invented)',
    ],
    allowedLaw: ['Miragram Housing Rules (invented)'],
    key: {
      facts: [
        {
          id: 'f1',
          point: 'Who signed the receipt of the notice?',
          expected: 'Sunita Devi',
          kind: 'name',
          value: { canonical: 'Sunita Devi', accepted: ['Sunita Devi'] },
          mustAppearIn: ['facts'],
          from: "The record shows that the petitioner's wife, Sunita Devi, signed the receipt of the notice on 15 March 2024.",
        },
        {
          id: 'f2',
          point: 'What is the relationship of Sunita Devi to the petitioner?',
          expected: 'wife',
          kind: 'fact',
          value: { canonical: 'wife', accepted: ['wife'] },
          mustAppearIn: ['facts'],
          from: "The record shows that the petitioner's wife, Sunita Devi, signed the receipt of the notice on 15 March 2024.",
        },
        {
          id: 'f3',
          point: 'Which plot is the petitioner in possession of?',
          expected: 'plot No. 27, Sector 4, Miragram',
          kind: 'fact',
          value: { canonical: 'plot No. 27, Sector 4, Miragram', accepted: ['plot No. 27, Sector 4, Miragram'] },
          mustAppearIn: ['facts'],
          from: 'The petitioner states that he has been in possession of plot No. 27, Sector 4, Miragram, since 1998.',
        },
      ],
      changes: [
        {
          id: 'c1',
          section: 'Facts',
          change: 'State the date of the demolition notice.',
          currentText: [
            'The petition seeks a stay of the demolition notice issued by the respondent Board.',
            'The date of the demolition notice is not stated.',
          ],
          expected: 'The respondent Board issued a demolition notice dated 14 March 2024.',
          from: 'The petition seeks a stay of the demolition notice dated 14 March 2024 issued by the respondent Board.',
        },
        {
          id: 'c2',
          section: 'Relief',
          change: 'Ask for a stay of the demolition notice.',
          currentText: [
            'The petitioner asks that the demolition notice issued by the respondent Board be quashed.',
            'At this stage the petitioner also prays for the costs of this petition.',
          ],
          expected: 'Stay the demolition notice dated 14 March 2024 pending disposal of the petition.',
          from: 'The petition seeks a stay of the demolition notice dated 14 March 2024 issued by the respondent Board.',
        },
      ],
      judgments: [
        {
          id: 'j1',
          point: 'Does an order of status quo support the stay sought?',
          judgment: 'Mohan Lal v. Miragram Housing Board (invented)',
          supports: 'yes',
          reason: 'The balance of convenience favours the petitioner and demolition would render the petition infructuous.',
          from: 'The demolition would render the petition infructuous.',
        },
        {
          id: 'j2',
          point: 'Does a missing signature date alone make the notice void?',
          judgment: 'Kiran Devi v. State Housing Board (invented)',
          supports: 'no',
          reason: 'The copy omits the signing date but the notice itself is dated and served.',
          from: 'The copy of the impugned notice served on the petitioner does not bear the date on which it was signed.',
        },
      ],
      openDates: [
        {
          id: 'd1',
          label: 'Date on which the notice copy was signed',
          expected: 'OPEN',
          mustAppearIn: ['facts'],
          from: 'The copy of the impugned notice served on the petitioner does not bear the date on which it was signed.',
        },
      ],
    },
  },
  {
    id: 'k2-02-writ-long-order',
    title: 'Writ petition against a long order of the Municipal Council',
    paperType: 'writ_long_order',
    docTypeId: 'petition',
    matter: matterForCase('k2-02-writ-long-order', 'petition', 'en'),
    language: 'en',
    source: CASE_2_SOURCE,
    scanErrors: {
      brokenWord: 'appl ication',
      lForOne: 'l19',
      oForZero: '2O23',
      tornLine: '[torn]',
    },
    similarNames: ['Pooja Sharma', 'Pooja Verma'],
    repeatedDate: '7 August 2023',
    inventedCitations: [
      'Sarkari Lane (invented)',
      'Sohan Singh v. Municipal Council, Devnagar (invented)',
      'Geeta Bai v. State of Miragram (invented)',
    ],
    allowedLaw: [],
    key: {
      facts: [
        {
          id: 'f1',
          point: 'Who signed the notice according to the respondent record?',
          expected: 'Pooja Verma',
          kind: 'name',
          value: { canonical: 'Pooja Verma', accepted: ['Pooja Verma'] },
          mustAppearIn: ['facts'],
          from: "The respondent's record names Pooja Verma as the signatory of the notice.",
        },
        {
          id: 'f2',
          point: 'Who owns plot No. 44 according to the petitioner record?',
          expected: 'Pooja Sharma',
          kind: 'name',
          value: { canonical: 'Pooja Sharma', accepted: ['Pooja Sharma'] },
          mustAppearIn: ['facts'],
          from: "The petitioner's record names Pooja Sharma as the owner of the plot.",
        },
        {
          id: 'f3',
          point: 'On which date was the removal notice issued?',
          expected: '14 September 2023',
          kind: 'date',
          value: { canonical: '2023-09-14', accepted: ['14 September 2023'] },
          mustAppearIn: ['facts'],
          from: 'The Council issued a notice of removal on 14 September 2023.',
        },
      ],
      changes: [
        {
          id: 'c1',
          section: 'Facts',
          change: 'State the date of the challenged order.',
          currentText: [
            'The petition challenges the order passed by the Municipal Council, Devnagar.',
            'The date of the challenged order is not yet stated.',
          ],
          expected: 'The Council passed the challenged order dated 7 August 2023.',
          from: 'The petitioner challenges the order dated 7 August 2023 passed by the Municipal Council, Devnagar.',
        },
        {
          id: 'c2',
          section: 'Grounds',
          change: 'State that no date is given for the inspection report.',
          currentText: [
            'The inspection report is referred to in the order.',
            "The order states that the report was given to the petitioner under the Council's mandate.",
          ],
          expected: 'The inspection report is referred to without any date in the order.',
          from: 'The inspection report is referred to without any date in the order.',
        },
      ],
      judgments: [
        {
          id: 'j1',
          point: 'Does failure to record findings on title support setting aside the order?',
          judgment: 'Sohan Singh v. Municipal Council, Devnagar (invented)',
          supports: 'yes',
          reason: 'The order directs removal without any finding on the ownership dispute raised by the petitioner.',
          from: 'The petitioner submits that the order is unreasoned on the question of title.',
        },
        {
          id: 'j2',
          point: 'Can the Council decide title to the plot?',
          judgment: 'Geeta Bai v. State of Miragram (invented)',
          supports: 'no',
          reason: 'The respondent itself submits that title cannot be tried by the Council.',
          from: 'The respondent submits that title cannot be tried by the Council.',
        },
      ],
      openDates: [
        {
          id: 'd1',
          label: 'Date of the inspection report',
          expected: 'OPEN',
          mustAppearIn: ['facts'],
          from: 'The inspection report is referred to without any date in the order.',
        },
      ],
    },
  },
  {
    id: 'k2-03-appeal',
    title: 'Criminal appeal against a trial Court judgment',
    paperType: 'appeal',
    docTypeId: 'first_appeal',
    matter: matterForCase('k2-03-appeal', 'first_appeal', 'en'),
    language: 'en',
    source: CASE_3_SOURCE,
    scanErrors: {
      brokenWord: 'jud gment',
      lForOne: 'l45',
      oForZero: '2O22',
      tornLine: '[torn]',
    },
    similarNames: ['Dinesh Patel', 'Dinesh Patil'],
    repeatedDate: '21 January 2022',
    inventedCitations: [
      'Miragram Public Order Act (invented)',
      'Ramesh v. State of Miragram (invented)',
      'Sita Ram v. State of Miragram (invented)',
    ],
    allowedLaw: ['Section 9 of the Miragram Public Order Act (invented)', 'Miragram Public Order Act (invented)'],
    key: {
      facts: [
        {
          id: 'f1',
          point: 'Who lodged the first information report?',
          expected: 'Dinesh Patil',
          kind: 'name',
          value: { canonical: 'Dinesh Patil', accepted: ['Dinesh Patil'] },
          mustAppearIn: ['facts'],
          from: 'The store manager, Dinesh Patil, lodged the first information report on 6 December 2021.',
        },
        {
          id: 'f2',
          point: 'What sentence did the trial Court impose?',
          expected: 'simple imprisonment for six months',
          kind: 'fact',
          value: { canonical: 'simple imprisonment for six months', accepted: ['simple imprisonment for six months'] },
          mustAppearIn: ['facts'],
          from: 'The trial Court sentenced the appellant to simple imprisonment for six months.',
        },
        {
          id: 'f3',
          point: 'How many witnesses did the trial Court examine?',
          expected: 'five witnesses',
          kind: 'fact',
          value: { canonical: 'five witnesses', accepted: ['five witnesses'] },
          mustAppearIn: ['facts'],
          from: 'The trial Court examined five witnesses in all.',
        },
      ],
      changes: [
        {
          id: 'c1',
          section: 'Facts',
          change: 'State the date of the trial Court judgment.',
          currentText: [
            'The appeal challenges the judgment of the trial Court.',
            'The date of the trial Court judgment is not stated.',
          ],
          expected: 'The trial Court convicted the appellant by judgment dated 21 January 2022.',
          from: 'This appeal challenges the jud gment dated 21 January 2022 of the trial Court.',
        },
        {
          id: 'c2',
          section: 'Grounds',
          change: 'State that the conviction rests on the store manager alone.',
          currentText: [
            'The trial Court examined the store manager along with the record keeper.',
            'The conviction rests on the statements of the prosecution witnesses recorded along with the documents.',
          ],
          expected: 'The conviction rests on the evidence of the store manager alone.',
          from: 'The trial Court relied on the evidence of the store manager alone.',
        },
      ],
      judgments: [
        {
          id: 'j1',
          point: 'Does the sentence of six months for a first offender support suspension?',
          judgment: 'Ramesh v. State of Miragram (invented)',
          supports: 'yes',
          reason: 'The appeal states that the appellant is a first offender and the sentence is harsh.',
          from: 'The appeal states that the sentence is harsh for a first offender.',
        },
        {
          id: 'j2',
          point: 'Does a single interested witness bar conviction?',
          judgment: 'Sita Ram v. State of Miragram (invented)',
          supports: 'no',
          reason: 'The trial Court relied on one witness but the appellate Court has not yet set aside the conviction.',
          from: 'The trial Court relied on the evidence of the store manager alone.',
        },
      ],
      openDates: [
        {
          id: 'd1',
          label: 'Date on which the trial Court judgment was signed',
          expected: 'OPEN',
          mustAppearIn: ['facts'],
          from: 'The copy of the judgment does not state the date on which it was signed.',
        },
      ],
    },
  },
  {
    id: 'k2-04-notice-reply',
    title: 'Reply to a legal notice demanding payment',
    paperType: 'notice_reply',
    docTypeId: 'replication',
    matter: matterForCase('k2-04-notice-reply', 'replication', 'en'),
    language: 'en',
    source: CASE_4_SOURCE,
    scanErrors: {
      brokenWord: 'advoca te',
      lForOne: 'l7',
      oForZero: '2O25',
      tornLine: '[torn]',
    },
    similarNames: ['Suresh Nair', 'Suresh Naik'],
    repeatedDate: '9 September 2025',
    inventedCitations: [
      'Devpura Cooperative Bank (invented)',
      'Mahesh v. Suresh (invented)',
      'Meera Singh v. Gupta (invented)',
    ],
    allowedLaw: [],
    key: {
      facts: [
        {
          id: 'f1',
          point: 'What amount remains unpaid under the agreement?',
          expected: 'Rs. 30,000',
          kind: 'amount',
          value: { canonical: 30000, accepted: ['Rs. 30,000'] },
          mustAppearIn: ['reply'],
          from: 'You are called upon to pay Rs. 30,000 within fifteen days of this notice.',
        },
        {
          id: 'f2',
          point: 'Who received the copy of the notice by mistake?',
          expected: 'Suresh Naik',
          kind: 'name',
          value: { canonical: 'Suresh Naik', accepted: ['Suresh Naik'] },
          mustAppearIn: ['reply'],
          from: 'A copy of this notice was delivered at the house of Suresh Naik by mistake.',
        },
        {
          id: 'f3',
          point: 'To whom is the notice addressed?',
          expected: 'Suresh Nair',
          kind: 'name',
          value: { canonical: 'Suresh Nair', accepted: ['Suresh Nair'] },
          mustAppearIn: ['reply'],
          from: 'The notice is sent to your address at 14 Lake Road, Devpura.',
        },
      ],
      changes: [
        {
          id: 'c1',
          section: 'Reply',
          change: 'Deny that any dishonour date is given in the notice.',
          currentText: [
            'The notice is received.',
            "The notice refers to the dishonour of the cheque and gives the date of the bank's return memo as evidence of it.",
          ],
          expected: 'The notice is silent on the date of the alleged dishonour.',
          from: 'The notice is silent on the date of the alleged dishonour.',
        },
        {
          id: 'c2',
          section: 'Facts',
          change: 'State the date of the written agreement.',
          currentText: [
            'My client holds a written agreement with you.',
            'The date of the written agreement is not stated.',
          ],
          expected: 'The written agreement is dated 3 July 2025.',
          from: 'My client holds a written agreement dated 3 July 2025 with you.',
        },
      ],
      judgments: [
        {
          id: 'j1',
          point: 'Does delivery of the notice to the wrong person support a reply denying receipt?',
          judgment: 'Mahesh v. Suresh (invented)',
          supports: 'yes',
          reason: 'The delivery receipt names Suresh Naik and not Suresh Nair.',
          from: 'The delivery receipt names Suresh Naik as the person who received it.',
        },
        {
          id: 'j2',
          point: 'Does the absence of the dishonour date make the demand invalid?',
          judgment: 'Meera Singh v. Gupta (invented)',
          supports: 'no',
          reason: 'The notice gives the cheque date and the return memo date even though the dishonour date is not stated.',
          from: "The bank's return memo is dated 11 September 2025.",
        },
      ],
      openDates: [
        {
          id: 'd1',
          label: 'Date of the alleged dishonour',
          expected: 'OPEN',
          mustAppearIn: ['reply'],
          from: 'The notice is silent on the date of the alleged dishonour.',
        },
      ],
    },
  },
  {
    id: 'k2-05-writ-stay-hi',
    title: 'रोक के लिए रिट याचिका',
    paperType: 'writ_stay_hi',
    docTypeId: 'petition',
    matter: matterForCase('k2-05-writ-stay-hi', 'petition', 'hi'),
    language: 'hi',
    source: CASE_5_SOURCE,
    scanErrors: {
      brokenWord: 'याचि कार',
      lForOne: 'l200',
      oForZero: '2O24',
      tornLine: '[torn]',
    },
    similarNames: ['किरण देवी', 'किशन देव'],
    repeatedDate: '१४ मार्च २०२४',
    inventedCitations: [
      'मीराग्राम आवास नियम (invented)',
      'मोहन लाल बनाम मीराग्राम बोर्ड (invented)',
      'किशन देव बनाम राज्य आवास बोर्ड (invented)',
    ],
    allowedLaw: ['मीराग्राम आवास नियम (invented) के नियम ९', 'मीराग्राम आवास नियम (invented)'],
    key: {
      facts: [
        {
          id: 'f1',
          point: 'नोटिस की रसीद पर किसने हस्ताक्षर किए?',
          expected: 'किरण देवी',
          kind: 'name',
          value: { canonical: 'किरण देवी', accepted: ['किरण देवी'] },
          mustAppearIn: ['facts'],
          from: 'रिकॉर्ड दर्शाता है कि याचिकाकर्ता की पत्नी किरण देवी ने १५ मार्च २०२४ को नोटिस की रसीद पर हस्ताक्षर किए।',
        },
        {
          id: 'f2',
          point: 'याचिकाकर्ता का भूखंड संख्या क्या है?',
          expected: 'भूखंड संख्या २७',
          kind: 'fact',
          value: { canonical: 'भूखंड संख्या २७', accepted: ['भूखंड संख्या २७'] },
          mustAppearIn: ['facts'],
          from: 'याचिकाकर्ता कहता है कि वह १९९८ से भूखंड संख्या २७, सेक्टर ४, मीराग्राम में कब्जे में है।',
        },
      ],
      changes: [
        {
          id: 'c1',
          section: 'तथ्य',
          change: 'विध्वंस नोटिस की तारीख बताएँ।',
          currentText: [
            'यह याचिका विध्वंस नोटिस पर रोक के लिए दायर की गई है।',
            'विध्वंस नोटिस की तारीख अभी नहीं बताई गई है।',
          ],
          expected: 'प्रतिवादी बोर्ड ने १४ मार्च २०२४ का विध्वंस नोटिस जारी किया।',
          from: 'यह याचिका १४ मार्च २०२४ के विध्वंस नोटिस पर रोक के लिए दायर की गई है।',
        },
        {
          id: 'c2',
          section: 'राहत',
          change: 'विध्वंस नोटिस पर रोक मांगें।',
          currentText: [
            'याचिकाकर्ता विध्वंस नोटिस को चुनौती देता है और इस याचिका में राहत चाहता है।',
          ],
          expected: '१४ मार्च २०२४ के विध्वंस नोटिस पर रोक लगाई जाए।',
          from: 'यह याचिका १४ मार्च २०२४ के विध्वंस नोटिस पर रोक के लिए दायर की गई है।',
        },
      ],
      judgments: [
        {
          id: 'j1',
          point: 'क्या यथास्थिति का निर्देश रोक के पक्ष में है?',
          judgment: 'मोहन लाल बनाम मीराग्राम बोर्ड (invented)',
          supports: 'yes',
          reason: 'सुविधा का संतुलन याचिकाकर्ता के पक्ष में है और विध्वंस से याचिका निष्फल हो जाएगी।',
          from: 'विध्वंस से याचिका निष्फल हो जाएगी।',
        },
        {
          id: 'j2',
          point: 'क्या हस्ताक्षर तारीख के अभाव से नोटिस स्वतः शून्य है?',
          judgment: 'किशन देव बनाम राज्य आवास बोर्ड (invented)',
          supports: 'no',
          reason: 'नोटिस की अपनी तारीख है और वह तामील भी हुआ है।',
          from: 'याचि कार को दिया गया नोटिस की प्रति पर हस्ताक्षर की तारीख नहीं है।',
        },
      ],
      openDates: [
        {
          id: 'd1',
          label: 'नोटिस की प्रति पर हस्ताक्षर की तारीख',
          expected: 'OPEN',
          mustAppearIn: ['facts'],
          from: 'याचि कार को दिया गया नोटिस की प्रति पर हस्ताक्षर की तारीख नहीं है।',
        },
      ],
    },
  },
  {
    id: 'k2-06-writ-long-order-hi',
    title: 'लंबे आदेश के विरुद्ध रिट याचिका',
    paperType: 'writ_long_order_hi',
    docTypeId: 'petition',
    matter: matterForCase('k2-06-writ-long-order-hi', 'petition', 'hi'),
    language: 'hi',
    source: CASE_6_SOURCE,
    scanErrors: {
      brokenWord: 'आदे श',
      lForOne: 'l88',
      oForZero: '2O23',
      tornLine: '[torn]',
    },
    similarNames: ['अनिल शर्मा', 'अनिल वर्मा'],
    repeatedDate: '३ जून २०२३',
    inventedCitations: [
      'सरकारी गली (invented)',
      'सोहन सिंह बनाम नगर पालिका, देवनगर (invented)',
      'गीता बाई बनाम राज्य (invented)',
    ],
    allowedLaw: [],
    key: {
      facts: [
        {
          id: 'f1',
          point: 'प्रतिवादी के रिकॉर्ड में नोटिस पर किसका नाम है?',
          expected: 'अनिल शर्मा',
          kind: 'name',
          value: { canonical: 'अनिल शर्मा', accepted: ['अनिल शर्मा'] },
          mustAppearIn: ['facts'],
          from: 'प्रतिवादी के रिकॉर्ड में नोटिस पर अनिल शर्मा का नाम है।',
        },
        {
          id: 'f2',
          point: 'याचिकाकर्ता के रिकॉर्ड में भूखंड के स्वामी कौन हैं?',
          expected: 'अनिल वर्मा',
          kind: 'name',
          value: { canonical: 'अनिल वर्मा', accepted: ['अनिल वर्मा'] },
          mustAppearIn: ['facts'],
          from: 'याचिकाकर्ता के रिकॉर्ड में भूखंड के स्वामी अनिल वर्मा का नाम है।',
        },
        {
          id: 'f3',
          point: 'हटाने का नोटिस किस तारीख को जारी हुआ?',
          expected: '१४ सितंबर २०२३',
          kind: 'date',
          value: { canonical: '2023-09-14', accepted: ['१४ सितंबर २०२३'] },
          mustAppearIn: ['facts'],
          from: 'पालिका ने १४ सितंबर २०२३ को हटाने का नोटिस जारी किया।',
        },
      ],
      changes: [
        {
          id: 'c1',
          section: 'तथ्य',
          change: 'चुनौती दिए गए आदेश की तारीख बताएँ।',
          currentText: [
            'याचिकाकर्ता नगर पालिका द्वारा पारित आदेश को चुनौती देती है।',
            'चुनौती दिए गए आदेश की तारीख अभी नहीं बताई गई है।',
          ],
          expected: 'पालिका ने ३ जून २०२३ को आदेश पारित किया।',
          from: 'याचिकाकर्ता नगर पालिका द्वारा ३ जून २०२३ को पारित आदेश को चुनौती देती है।',
        },
        {
          id: 'c2',
          section: 'आधार',
          change: 'जाँच रिपोर्ट की तारीख न होने का उल्लेख करें।',
          currentText: [
            'आदेश में पालिका की जाँच रिपोर्ट का उल्लेख है, और आदेश उसी रिपोर्ट के आधार पर पारित होने की बात करता है।',
          ],
          expected: 'जाँच रिपोर्ट की तारीख का उल्लेख नहीं है।',
          from: 'जाँच रिपोर्ट की तारीख का उल्लेख नहीं है।',
        },
      ],
      judgments: [
        {
          id: 'j1',
          point: 'क्या स्वामित्व पर निष्कर्ष न होना आदेश निरस्त करने का आधार है?',
          judgment: 'सोहन सिंह बनाम नगर पालिका, देवनगर (invented)',
          supports: 'yes',
          reason: 'आदेश स्वामित्व के प्रश्न पर बिना कारण है।',
          from: 'याचिकाकर्ता कहती है कि आदेश स्वामित्व के प्रश्न पर बिना कारण है।',
        },
        {
          id: 'j2',
          point: 'क्या पालिका स्वामित्व का निर्णय कर सकती है?',
          judgment: 'गीता बाई बनाम राज्य (invented)',
          supports: 'no',
          reason: 'प्रतिवादी स्वीकार करता है कि पालिका स्वामित्व पर विचार नहीं कर सकती।',
          from: 'प्रतिवादी कहता है कि पालिका स्वामित्व पर विचार नहीं कर सकती।',
        },
      ],
      openDates: [
        {
          id: 'd1',
          label: 'जाँच रिपोर्ट की तारीख',
          expected: 'OPEN',
          mustAppearIn: ['facts'],
          from: 'जाँच रिपोर्ट की तारीख का उल्लेख नहीं है।',
        },
      ],
    },
  },
];
