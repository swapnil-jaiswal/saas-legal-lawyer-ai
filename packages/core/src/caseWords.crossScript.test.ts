// HIGH 2 (crnames11): cross-script name pairs from the review and 400 fresh pairs of common Indian names, hidden from
// a Latin person in Devanagari text and from a Devanagari person in Latin text.
import { describe, expect, it } from 'vitest'
import { matterOf, personOf, stampOf } from './caseFixtures'
import { withCaseNames } from './caseWords'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'

const registerMatter = () => matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties: [] })

const wordsOf = (name: string): string[] => name.split(/\s+/u).filter((word) => word.length >= 2)
const hides = (latin: string, dev: string): [boolean, boolean] => {
  const textDev = `${dev} ने कहा।`
  const gDev = withCaseNames(registerMatter(), [textDev], [personOf('p1', latin)], stampOf().newId)
  const mapDev = buildMaskMapFromParties(gDev.matter.parties)
  const maskedDev = mask(textDev, mapDev)
  const devOk = gDev.added.includes(latin) && !wordsOf(dev).some((word) => maskedDev.includes(word))
    && findUnmasked(maskedDev, mapDev).length === 0 && unmask(maskedDev, mapDev) === textDev
  const textLat = `${latin} signed the deed.`
  const gLat = withCaseNames(registerMatter(), [textLat], [personOf('p1', dev)], stampOf().newId)
  const mapLat = buildMaskMapFromParties(gLat.matter.parties)
  const maskedLat = mask(textLat, mapLat)
  const latOk = gLat.added.includes(dev) && !wordsOf(latin).some((word) => maskedLat.includes(word))
    && findUnmasked(maskedLat, mapLat).length === 0 && unmask(maskedLat, mapLat) === textLat
  return [devOk, latOk]
}

const REPORTED = `
Siddharth Naik|सिद्धार्थ नायक
Nandhini Naik|नंदिनी नायक
Manas Naik|मानस नायक
Sunil Naik|सुनील नायक
Naveen Rathod|नवीन राठौड़
Bimal Rathod|बिमल राठौड़
Sunita Rathod|सुनीता राठौड़
Yogesh Gaikwad|योगेश गायकवाड़
Hetal Gaikwad|हेतल गायकवाड़
Reena Gaikwad|रीना गायकवाड़
Mamta Baruah|ममता बरुआ
Arif Baruah|आरिफ बरुआ
Sumit Baruah|सुमित बरुआ
Harish Tirkey|हरीश तिर्की
Manoj Tirkey|मनोज तिर्की
Mary Tirkey|मैरी तिर्की
Srinivas Bhatia|श्रीनिवास भाटिया
Srinivas Bedi|श्रीनिवास बेदी
Sekar Mittal|शेखर मित्तल
Sekar Mishra|शेखर मिश्रा
Sowmya Banerjee|सौम्या बनर्जी
Sridevi Saikia|श्रीदेवी शैकिया
George Gill|जॉर्ज गिल
John Sharma|जॉन शर्मा
Peter Tiwari|पीटर तिवारी
Mathew Joshi|मैथ्यू जोशी
Annie Shetty|एनी शेट्टी
Rosy Khan|रोज़ी खान
David Arora|डेविड अरोड़ा
Stephen Jain|स्टीफन जैन
Ghulam Kulkarni|गुलाम कुलकर्णी
Jignesh Ansari|जिग्नेश अंसारी
Balwinder Bansal|बलविंदर बंसल
Harjinder Mehrotra|हरजिंदर मेहरोत्रा
Sukhwinder Kamath|सुखविंदर कामथ
Rupinder Bhardwaj|रूपिंदर भारद्वाज
Ayesha Jadhav|आयशा जाधव
`.trim().split('\n').map((line) => line.split('|') as [string, string])

describe('HIGH 2 crnames11: cross-script name pairs', () => {
  it('hides every pair named in the finding both ways', () => {
    const failed: string[] = []
    for (const [latin, dev] of REPORTED) {
      const [d, l] = hides(latin, dev)
      if (!d || !l) failed.push(`${latin}/${dev} dev=${String(d)} lat=${String(l)}`)
    }
    process.stdout.write(`\nreported pairs: ${String(REPORTED.length - failed.length)}/${String(REPORTED.length)} both ways; failed: ${JSON.stringify(failed)}\n`)
    expect(failed).toEqual([])
  }, 120_000)

  it('hides 400 fresh pairs of common Indian names at 98% both ways', () => {
    const failed: string[] = []
    for (const line of FRESH) {
      const [latin, dev] = line.split('|') as [string, string]
      const [d, l] = hides(latin, dev)
      if (!d || !l) failed.push(`${latin}/${dev}`)
    }
    const ratio = (FRESH.length - failed.length) / FRESH.length
    process.stdout.write(`\nfresh pairs: ${String(FRESH.length - failed.length)}/${String(FRESH.length)} both ways (${(ratio * 100).toFixed(1)}%); failed: ${JSON.stringify(failed.slice(0, 20))}\n`)
    expect(ratio).toBeGreaterThanOrEqual(0.98)
  }, 300_000)
})

const FRESH = `
Aarav Sharma|आरव शर्मा
Abhay Tiwari|अभय तिवारी
Abhijit Patel|अभिजीत पटेल
Aditya Desai|आदित्य देसाई
Ajay Qureshi|अजय कुरैशी
Akash Sethi|आकाश सेठी
Akshay Shukla|अक्षय शुक्ल
Aman Nigam|अमन निगम
Amit Dutta|अमित दत्ता
Anand Rana|आनंद राणा
Anil Soni|अनिल सोनी
Anirudh Pal|अनिरुद्ध पाल
Ankit Gowda|अंकित गौड़ा
Arjun Modi|अर्जुन मोदी
Arun Dhillon|अरुण ढिल्लों
Ashok Talwar|अशोक तलवार
Atul Hashmi|अतुल हाशमी
Avinash Tirkey|अविनाश तिर्की
Ayush Pawar|आयुष पवार
Balram Rastogi|बलराम रस्तोगी
Bharat Purohit|भारत पुरोहित
Bhaskar Deshpande|भास्कर देशपांडे
Chetan Bhattacharya|चेतन भट्टाचार्य
Darshan Nandy|दर्शन नंदी
Deepak Chandrasekhar|दीपक चंद्रशेखर
Dinesh Kumar|दिनेश कुमार
Gaurav Rajput|गौरव राजपूत
Girish Reddy|गिरीश रेड्डी
Gopal Chopra|गोपाल चोपड़ा
Harish Malik|हरीश मलिक
Harsh Trivedi|हर्ष त्रिवेदी
Hemant Mittal|हेमंत मित्तल
Himanshu Banerjee|हिमांशु बनर्जी
Hitesh Sarkar|हितेश सरकार
Jagdish Dwivedi|जगदीश द्विवेदी
Jai Prasad|जय प्रसाद
Jitendra Naidu|जितेंद्र नायडू
Kailash Shenoy|कैलाश शेनोय
Kamal Gill|कमल गिल
Karan Malhotra|करण मल्होत्रा
Karthik Ali|कार्तिक अली
Keshav Rathod|केशव राठौड़
Kishore Deshmukh|किशोर देशमुख
Krishna Jagtap|कृष्ण जगताप
Kunal Varshney|कुणाल वार्ष्णेय
Lalit Salunkhe|ललित सालुंखे
Madhav Bapat|माधव बापट
Mahesh Majumdar|महेश मजूमदार
Manish Venkataraman|मनीष वेंकटरमण
Manoj Verma|मनोज वर्मा
Mayank Pandey|मयंक पांडे
Mihir Joshi|मिहिर जोशी
Mohan Shetty|मोहन शेट्टी
Mukesh Khan|मुकेश खान
Naresh Arora|नरेश अरोड़ा
Naveen Bansal|नवीन बंसल
Neeraj Mehrotra|नीरज मेहरोत्रा
Nilesh Sen|निलेश सेन
Nitin Negi|नितिन नेगी
Omkar Khandelwal|ओंकार खंडेलवाल
Pankaj Nambiar|पंकज नंबियार
Parth Kamath|पार्थ कामथ
Pawan Gandhi|पवन गांधी
Pradeep Bains|प्रदीप बैंस
Prakash Vohra|प्रकाश वोहरा
Pranav Beg|प्रणव बेग
Prashant Saikia|प्रशांत शैकिया
Prem Chavan|प्रेम चव्हाण
Rahul Sinha|राहुल सिन्हा
Rajesh Bhandari|राजेश भंडारी
Rakesh Apte|राकेश आपटे
Ramesh Chattopadhyay|रमेश चट्टोपाध्याय
Ravi Krishnan|रवि कृष्णन
Rohan Narasimhan|रोहन नरसिम्हन
Rohit Yadav|रोहित यादव
Sachin Mehta|सचिन मेहता
Sahil Rao|साहिल राव
Sameer Agarwal|समीर अग्रवाल
Sandeep Kapoor|संदीप कपूर
Sanjay Pandit|संजय पंडित
Santosh Bhargava|संतोष भार्गव
Satish Ghosh|सतीश घोष
Saurabh Chakraborty|सौरभ चक्रवर्ती
Shailesh Upadhyay|शैलेश उपाध्याय
Shankar Saini|शंकर सैनी
Sharad Choudhary|शरद चौधरी
Shubham Dave|शुभम दवे
Siddharth Sandhu|सिद्धार्थ संधू
Sohan Mehra|सोहन मेहरा
Subhash Ahmed|सुभाष अहमद
Sudhir Gaikwad|सुधीर गायकवाड़
Sumit Patil|सुमित पाटिल
Sunil Wagh|सुनील वाघ
Suraj Tyagi|सूरज त्यागी
Suresh Kadam|सुरेश कदम
Tushar Karnik|तुषार कर्णिक
Uday Sengupta|उदय सेनगुप्ता
Umesh Natarajan|उमेश नटराजन
Vaibhav Gupta|वैभव गुप्ता
Varun Chauhan|वरुण चौहान
Vijay Nair|विजय नायर
Vikas Dubey|विकास दुबे
Vikram Ansari|विक्रम अंसारी
Vinay Batra|विनय बत्रा
Vinod Jain|विनोद जैन
Vishal Mukherjee|विशाल मुखर्जी
Vivek Das|विवेक दास
Yash Rawat|यश रावत
Yuvraj Maheshwari|युवराज माहेश्वरी
Aarti Menon|आरती मेनन
Aditi Bhat|आदिति भट
Aishwarya Amin|ऐश्वर्या अमीन
Akanksha Chadha|आकांक्षा चड्ढा
Alka Sheikh|अलका शेख
Amrita Kaushik|अमृता कौशिक
Ananya Bhardwaj|अनन्या भारद्वाज
Anjali Sawant|अंजलि सावंत
Ankita Chaudhary|अंकिता चौधरी
Archana Ojha|अर्चना ओझा
Asha Paranjpe|आशा परांजपे
Ashwini Basu|अश्विनी बसु
Bhavna Subramanian|भावना सुब्रमण्यम
Bhumika Reddappa|भूमिका रेड्डप्पा
Deepa Mishra|दीपा मिश्रा
Deepika Shah|दीपिका शाह
Devika Kulkarni|देविका कुलकर्णी
Diksha Srivastava|दीक्षा श्रीवास्तव
Divya Khanna|दिव्या खन्ना
Ekta Tripathi|एकता त्रिपाठी
Gauri Mathur|गौरी माथुर
Gayatri Bose|गायत्री बोस
Geeta Thakur|गीता ठाकुर
Harshita Pathak|हर्षिता पाठक
Hema Prajapati|हेमा प्रजापति
Himani Hegde|हिमानी हेगड़े
Isha Parikh|ईशा पारिख
Ishita Grewal|इशिता ग्रेवाल
Janaki Tandon|जानकी टंडन
Jaya Farooqui|जया फारूकी
Jyoti Baruah|ज्योति बरुआ
Kajal Shinde|काजल शिंदे
Kalpana Nayak|कल्पना नायक
Kanika Shastri|कनिका शास्त्री
Karishma Bhosale|करिश्मा भोसले
Kavita Dev|कविता देव
Kavya Dey|काव्या दे
Khushi Balakrishnan|खुशी बालकृष्णन
Kirti Singh|कीर्ति सिंह
Kritika Rathore|कृतिका राठौर
Lakshmi Iyer|लक्ष्मी अय्यर
Lata Bhatia|लता भाटिया
Madhuri Siddiqui|माधुरी सिद्दीकी
Mahima Saxena|महिमा सक्सेना
Malini Goyal|मालिनी गोयल
Mamta Chatterjee|ममता चटर्जी
Manisha Roy|मनीषा रॉय
Mansi Bisht|मानसी बिष्ट
Meenakshi Jaiswal|मीनाक्षी जायसवाल
Meera Pillai|मीरा पिल्लै
Megha Pai|मेघा पाई
Mohini Kaur|मोहिनी कौर
Monika Duggal|मोनिका दुग्गल
Muskan Hussain|मुस्कान हुसैन
Naina Naik|नैना नायक
Namrata Jadhav|नम्रता जाधव
Nandini More|नंदिनी मोरे
Navya Garg|नव्या गर्ग
Neelam Kamble|नीलम कांबले
Neha Thatte|नेहा ठट्टे
Nidhi Ganguly|निधि गांगुली
Nikita Raghavan|निकिता राघवन
Nirmala Sharma|निर्मला शर्मा
Nisha Tiwari|निशा तिवारी
Nivedita Patel|निवेदिता पटेल
Pallavi Desai|पल्लवी देसाई
Parul Qureshi|पारुल कुरैशी
Payal Sethi|पायल सेठी
Pooja Shukla|पूजा शुक्ल
Poonam Nigam|पूनम निगम
Prachi Dutta|प्राची दत्ता
Pragati Rana|प्रगति राणा
Preeti Soni|प्रीति सोनी
Priya Pal|प्रिया पाल
Priyanka Gowda|प्रियंका गौड़ा
Radha Modi|राधा मोदी
Rani Dhillon|रानी ढिल्लों
Rashmi Talwar|रश्मि तलवार
Reema Hashmi|रीमा हाशमी
Rekha Tirkey|रेखा तिर्की
Renuka Pawar|रेणुका पवार
Reshma Rastogi|रेश्मा रस्तोगी
Riya Purohit|रिया पुरोहित
Ruchi Deshpande|रुचि देशपांडे
Rupali Bhattacharya|रूपाली भट्टाचार्य
Sakshi Nandy|साक्षी नंदी
Saloni Chandrasekhar|सलोनी चंद्रशेखर
Sangeeta Kumar|संगीता कुमार
Sanjana Rajput|संजना राजपूत
Sarita Reddy|सरिता रेड्डी
Savita Chopra|सविता चोपड़ा
Seema Malik|सीमा मलिक
Shalini Trivedi|शालिनी त्रिवेदी
Shanti Mittal|शांति मित्तल
Sheetal Banerjee|शीतल बनर्जी
Shikha Sarkar|शिखा सरकार
Shilpa Dwivedi|शिल्पा द्विवेदी
Shivani Prasad|शिवानी प्रसाद
Shobha Naidu|शोभा नायडू
Shraddha Shenoy|श्रद्धा शेनोय
Shreya Gill|श्रेया गिल
Shruti Malhotra|श्रुति मल्होत्रा
Shweta Ali|श्वेता अली
Simran Rathod|सिमरन राठौड़
Sita Deshmukh|सीता देशमुख
Smita Jagtap|स्मिता जगताप
Sneha Varshney|स्नेहा वार्ष्णेय
Sonal Salunkhe|सोनल सालुंखे
Sonam Bapat|सोनम बापट
Sonia Majumdar|सोनिया मजूमदार
Sunita Venkataraman|सुनीता वेंकटरमण
Supriya Verma|सुप्रिया वर्मा
Sushma Pandey|सुष्मा पांडे
Swati Joshi|स्वाति जोशी
Tanvi Shetty|तन्वी शेट्टी
Tara Khan|तारा खान
Tanya Arora|तन्या अरोड़ा
Trisha Bansal|त्रिशा बंसल
Tulsi Mehrotra|तुलसी मेहरोत्रा
Uma Sen|उमा सेन
Urvashi Negi|उर्वशी नेगी
Usha Khandelwal|उषा खंडेलवाल
Vaishali Nambiar|वैशाली नंबियार
Vandana Kamath|वंदना कामथ
Varsha Gandhi|वर्षा गांधी
Veena Bains|वीणा बैंस
Vibha Vohra|विभा वोहरा
Vidya Beg|विद्या बेग
Vinita Saikia|विनीता शैकिया
Yamini Chavan|यामिनी चव्हाण
Yashoda Sinha|यशोदा सिन्हा
Yogita Bhandari|योगिता भंडारी
Trupti Apte|तृप्ति आपटे
Hrishikesh Chattopadhyay|ऋषिकेश चट्टोपाध्याय
Riddhi Krishnan|ऋद्धि कृष्णन
Srinivas Narasimhan|श्रीनिवास नरसिम्हन
Sridevi Yadav|श्रीदेवी यादव
Sowmya Mehta|सौम्या मेहता
Sekar Rao|शेखर राव
Venkatesh Agarwal|वेंकटेश अग्रवाल
Krishnan Kapoor|कृष्णन कपूर
Subramanian Pandit|सुब्रमण्यम पंडित
Venkat Bhargava|वेंकट भार्गव
Sridhar Ghosh|श्रीधर घोष
Srikanth Chakraborty|श्रीकांत चक्रवर्ती
Raghavendra Upadhyay|राघवेंद्र उपाध्याय
Nagesh Saini|नागेश सैनी
Satyanarayana Choudhary|सत्यनारायण चौधरी
Gurpreet Dave|गुरप्रीत दवे
Harpreet Sandhu|हरप्रीत संधू
Manpreet Mehra|मनप्रीत मेहरा
Jaspreet Ahmed|जसप्रीत अहमद
Simranjit Gaikwad|सिमरनजीत गायकवाड़
Ranjit Patil|रंजीत पाटिल
Baljit Wagh|बलजीत वाघ
Kuldeep Tyagi|कुलदीप त्यागी
Parminder Kadam|परमिंदर कदम
Jaswinder Karnik|जसविंदर कर्णिक
Manjinder Sengupta|मंजिंदर सेनगुप्ता
Gagandeep Natarajan|गगनदीप नटराजन
Amandeep Gupta|अमनदीप गुप्ता
Harjot Chauhan|हरजोत चौहान
Navjot Nair|नवजोत नायर
Sukhdev Dubey|सुखदेव दुबे
Gurmeet Ansari|गुरमीत अंसारी
Jasbir Batra|जसबीर बत्रा
Surjit Jain|सुरजीत जैन
Balwinder Mukherjee|बलविंदर मुखर्जी
Harjinder Das|हरजिंदर दास
Sukhwinder Rawat|सुखविंदर रावत
Rupinder Maheshwari|रूपिंदर माहेश्वरी
Jignesh Menon|जिग्नेश मेनन
Rupesh Bhat|रूपेश भट
Ghanashyam Amin|घनश्याम अमीन
Bhushan Chadha|भूषण चड्ढा
Shrikant Sheikh|श्रीकांत शेख
Vaishnav Kaushik|वैष्णव कौशिक
Ayesha Bhardwaj|आयशा भारद्वाज
Arif Sawant|आरिफ सावंत
Imran Chaudhary|इमरान चौधरी
Salman Ojha|सलमान ओझा
Rizwan Paranjpe|रिज़वान परांजपे
Farida Basu|फरीदा बसु
Nasreen Subramanian|नसरीन सुब्रमण्यम
Salma Reddappa|सलमा रेड्डप्पा
Shabana Mishra|शबाना मिश्रा
Tabassum Shah|तबस्सुम शाह
Rukhsana Kulkarni|रुखसाना कुलकर्णी
Wasim Srivastava|वसीम श्रीवास्तव
Naseem Khanna|नसीम खन्ना
Rashid Tripathi|राशिद त्रिपाठी
Khalid Mathur|खालिद माथुर
Sajid Bose|साजिद बोस
Wajid Thakur|वाजिद ठाकुर
Javed Pathak|जावेद पाठक
Naveed Prajapati|नवीद प्रजापति
Firdaus Hegde|फिरदौस हेगड़े
Shakeel Parikh|शकील पारिख
Nadeem Grewal|नदीम ग्रेवाल
Sameena Tandon|समीना टंडन
Yasmin Farooqui|यास्मीन फारूकी
Rubina Baruah|रुबीना बरुआ
Shabnam Shinde|शबनम शिंदे
Farhan Nayak|फरहान नायक
Ghulam Shastri|गुलाम शास्त्री
Zaid Bhosale|ज़ैद भोसले
Zoya Dev|ज़ोया देव
Zara Dey|ज़ारा दे
Aamir Balakrishnan|आमिर बालकृष्णन
George Singh|जॉर्ज सिंह
John Rathore|जॉन राठौर
Peter Iyer|पीटर अय्यर
Mathew Bhatia|मैथ्यू भाटिया
Annie Siddiqui|एनी सिद्दीकी
Rosy Saxena|रोज़ी सक्सेना
David Goyal|डेविड गोयल
Stephen Chatterjee|स्टीफन चटर्जी
Thomas Roy|थॉमस रॉय
James Bisht|जेम्स बिष्ट
Mary Jaiswal|मैरी जायसवाल
Joseph Pillai|जोसेफ पिल्लै
Michael Pai|माइकल पाई
Daniel Kaur|डैनियल कौर
Samuel Duggal|सैमुअल दुग्गल
Sarah Hussain|सारा हुसैन
Elizabeth Naik|एलिजाबेथ नायक
Richard Jadhav|रिचर्ड जाधव
Robert More|रॉबर्ट मोरे
William Garg|विलियम गर्ग
Charles Kamble|चार्ल्स कांबले
Henry Thatte|हेनरी ठट्टे
Edward Ganguly|एडवर्ड गांगुली
Francis Raghavan|फ्रांसिस राघवन
Patrick Sharma|पैट्रिक शर्मा
Anthony Tiwari|एंथनी तिवारी
Paul Patel|पॉल पटेल
Simon Desai|साइमन देसाई
Philip Qureshi|फिलिप कुरैशी
Andrew Sethi|एंड्रयू सेठी
Mark Shukla|मार्क शुक्ल
Luke Nigam|ल्यूक निगम
Christina Dutta|क्रिस्टीना दत्ता
Maria Rana|मारिया राणा
Anna Soni|अन्ना सोनी
Susan Pal|सुज़ैन पाल
Helen Gowda|हेलेन गौड़ा
Grace Modi|ग्रेस मोदी
Joyce Dhillon|जॉयस ढिल्लों
Mercy Talwar|मर्सी तलवार
Lily Hashmi|लिली हाशमी
Rose Tirkey|रोज़ तिर्की
Ruby Pawar|रूबी पवार
Aarav Bhosale|आरव भोसले
Abhay Dev|अभय देव
Abhijit Dey|अभिजीत दे
Aditya Balakrishnan|आदित्य बालकृष्णन
Ajay Singh|अजय सिंह
Akash Rathore|आकाश राठौर
Akshay Iyer|अक्षय अय्यर
Aman Bhatia|अमन भाटिया
Amit Siddiqui|अमित सिद्दीकी
Anand Saxena|आनंद सक्सेना
Anil Goyal|अनिल गोयल
Anirudh Chatterjee|अनिरुद्ध चटर्जी
Ankit Roy|अंकित रॉय
Arjun Bisht|अर्जुन बिष्ट
Arun Jaiswal|अरुण जायसवाल
Ashok Pillai|अशोक पिल्लै
Atul Pai|अतुल पाई
Avinash Kaur|अविनाश कौर
Ayush Duggal|आयुष दुग्गल
Balram Hussain|बलराम हुसैन
Bharat Naik|भारत नायक
Bhaskar Jadhav|भास्कर जाधव
Chetan More|चेतन मोरे
Darshan Garg|दर्शन गर्ग
Deepak Kamble|दीपक कांबले
Dinesh Thatte|दिनेश ठट्टे
Gaurav Ganguly|गौरव गांगुली
Girish Raghavan|गिरीश राघवन
Gopal Sharma|गोपाल शर्मा
Harish Tiwari|हरीश तिवारी
Harsh Patel|हर्ष पटेल
Hemant Desai|हेमंत देसाई
Himanshu Qureshi|हिमांशु कुरैशी
Hitesh Sethi|हितेश सेठी
Jagdish Shukla|जगदीश शुक्ल
Jai Nigam|जय निगम
Jitendra Dutta|जितेंद्र दत्ता
Kailash Rana|कैलाश राणा
Kamal Soni|कमल सोनी
`.trim().split('\n')
