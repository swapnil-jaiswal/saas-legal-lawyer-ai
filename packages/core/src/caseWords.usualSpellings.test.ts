// HIGH 1 (crnames10): the usual spellings of common first names across the scripts. The reported leaks and 300
// common Indian first names of this test, hidden in Devanagari text from a Latin person and in Latin text from a
// Devanagari person, must hide the name in both directions.
import { describe, expect, it } from 'vitest'
import { matterOf, personOf, stampOf } from './caseFixtures'
import { withCaseNames } from './caseWords'
import { buildMaskMapFromParties, findUnmasked, mask, unmask } from './masking'

const registerMatter = () => matterOf({ caseRegister: { version: 1, state: 'in', links: [] }, parties: [] })

const hidesBothWays = (latin: string, dev: string): boolean => {
  const gDev = withCaseNames(registerMatter(), [`${dev} ने कहा।`], [personOf('p1', latin)], stampOf().newId)
  const mapDev = buildMaskMapFromParties(gDev.matter.parties)
  const maskedDev = mask(`${dev} ने कहा।`, mapDev)
  const devOk = gDev.added.includes(latin) && !maskedDev.includes(dev) && findUnmasked(maskedDev, mapDev).length === 0
  const gLat = withCaseNames(registerMatter(), [`${latin} signed the deed.`], [personOf('p1', dev)], stampOf().newId)
  const mapLat = buildMaskMapFromParties(gLat.matter.parties)
  const maskedLat = mask(`${latin} signed the deed.`, mapLat)
  const latOk = gLat.added.includes(dev) && !maskedLat.includes(latin) && findUnmasked(maskedLat, mapLat).length === 0
  return devOk && latOk
}

describe('HIGH 1 crnames10: usual spellings of first names across the scripts', () => {
  it.each([
    ['Hrishikesh Sharma', 'ऋषिकेश शर्मा'],
    ['Siddhi Sharma', 'सिद्धि शर्मा'],
    ['Riddhi Sharma', 'ऋद्धि शर्मा'],
    ['Trupti Sharma', 'तृप्ति शर्मा'],
    ['Yagnesh Sharma', 'यज्ञेश शर्मा'],
    ['Myra Sharma', 'मायरा शर्मा'],
    ['Mrityunjay Sharma', 'मृत्युंजय शर्मा'],
    ['Pradyuman Sharma', 'प्रद्युम्न शर्मा'],
    ['Dhananjay Sharma', 'धनंजय शर्मा'],
    ['Satchidanand Sharma', 'सच्चिदानंद शर्मा'],
    ['Smythe Sharma', 'स्मिथ शर्मा'],
    ['Rhythm Sharma', 'रिदम शर्मा'],
    ['Kamlesh Sharma', 'कमलेश शर्मा'],
  ])('hides %s and %s on either side', (latin, dev) => {
    const gDev = withCaseNames(registerMatter(), [`${dev} ने कहा।`], [personOf('p1', latin)], stampOf().newId)
    expect(gDev.added, dev).toEqual([latin])
    const mapDev = buildMaskMapFromParties(gDev.matter.parties)
    const maskedDev = mask(`${dev} ने कहा।`, mapDev)
    expect(maskedDev, `${latin} in ${dev}`).not.toContain(dev.split(' ')[0] as string)
    expect(findUnmasked(maskedDev, mapDev)).toEqual([])
    expect(unmask(maskedDev, mapDev)).toBe(`${dev} ने कहा।`)
    const gLat = withCaseNames(registerMatter(), [`${latin} signed the deed.`], [personOf('p1', dev)], stampOf().newId)
    expect(gLat.added, latin).toEqual([dev])
    const mapLat = buildMaskMapFromParties(gLat.matter.parties)
    const maskedLat = mask(`${latin} signed the deed.`, mapLat)
    expect(maskedLat, `${dev} in ${latin}`).not.toContain(latin.split(' ')[0] as string)
    expect(findUnmasked(maskedLat, mapLat)).toEqual([])
    expect(unmask(maskedLat, mapLat)).toBe(`${latin} signed the deed.`)
  })

  it('hides the usual th and ज्ञ spellings', () => {
    for (const [latin, dev] of [['Karthik', 'कार्तिक'], ['Thakur', 'ठाकुर'], ['Atharv', 'अथर्व'],
      ['Gyan', 'ज्ञान'], ['Yagya', 'यज्ञ'], ['Kshama', 'क्षमा']] as const) {
      expect(hidesBothWays(latin, dev), `${latin}/${dev}`).toBe(true)
    }
  })

  const NAME_PAIRS = `
Aarav|आरव
Aakash|आकाश
Aamir|आमिर
Aaryan|आर्यन
Abhay|अभय
Abhijit|अभिजीत
Abhishek|अभिषेक
Abhinav|अभिनव
Adarsh|आदर्श
Aditya|आदित्य
Advait|अद्वैत
Agastya|अगस्त्य
Ajay|अजय
Ajit|अजीत
Akhil|अखिल
Akshay|अक्षय
Alok|अलोक
Aman|अमन
Amardeep|अमरदीप
Amit|अमित
Amol|अमोल
Anand|आनंद
Anant|अनंत
Aniket|अनिकेत
Anil|अनिल
Anirudh|अनिरुद्ध
Anish|अनीश
Ankit|अंकित
Ankur|अंकुर
Ansh|अंश
Anshul|अंशुल
Anubhav|अनुभव
Arjun|अर्जुन
Arnav|अर्णव
Aryan|आर्यन
Ashish|आशीष
Ashok|अशोक
Atharv|अथर्व
Atul|अतुल
Avinash|अविनाश
Ayush|आयुष
Badal|बादल
Balaji|बालाजी
Balram|बलराम
Bhavesh|भावेश
Bhuvan|भुवन
Bhaskar|भास्कर
Bharat|भारत
Chetan|चेतन
Chirag|चिराग
Darshan|दर्शन
Deepak|दीपक
Dev|देव
Devansh|देवांश
Dharmesh|धर्मेश
Dheeraj|धीरज
Dhruv|ध्रुव
Dinesh|दिनेश
Divyansh|दिव्यांश
Ekansh|एकांश
Farhan|फरहान
Gaurav|गौरव
Girish|गिरीश
Gopal|गोपाल
Govind|गोविंद
Gyan|ज्ञान
Harendra|हरेंद्र
Haresh|हरेश
Harish|हरीश
Harsh|हर्ष
Harshit|हर्षित
Hemant|हेमंत
Himanshu|हिमांशु
Hitesh|हितेश
Hrithik|ऋतिक
Hrishikesh|ऋषिकेश
Ishaan|ईशान
Jagdish|जगदीश
Jai|जय
Jatin|जतिन
Jayant|जयंत
Jitendra|जितेंद्र
Kabir|कबीर
Kailash|कैलाश
Kalyan|कल्याण
Kamal|कमल
Karan|करण
Karthik|कार्तिक
Kashyap|कश्यप
Keshav|केशव
Ketan|केतन
Kishore|किशोर
Kirtan|कीर्तन
Krishna|कृष्ण
Kunal|कुणाल
Lakshay|लक्ष्य
Lalit|ललित
Madhav|माधव
Mahesh|महेश
Manav|मानव
Manish|मनीष
Manoj|मनोज
Mayank|मयंक
Mehul|मेहुल
Mihir|मिहिर
Milind|मिलिंद
Mithun|मिथुन
Mohan|मोहन
Mohit|मोहित
Mukesh|मुकेश
Naman|नमन
Nandan|नंदन
Naresh|नरेश
Naveen|नवीन
Neeraj|नीरज
Nilesh|निलेश
Nitin|नितिन
Nirav|निरव
Omkar|ओंकार
Pankaj|पंकज
Paras|पारस
Paresh|परेश
Parth|पार्थ
Pawan|पवन
Piyush|पीयूष
Pradeep|प्रदीप
Prakash|प्रकाश
Pranav|प्रणव
Pranay|प्रणय
Prashant|प्रशांत
Prateek|प्रतीक
Prem|प्रेम
Pulkit|पुलकित
Puneet|पुनीत
Raghav|राघव
Rahul|राहुल
Raj|राज
Rajat|रजत
Rajeev|राजीव
Rajesh|राजेश
Rakesh|राकेश
Raman|रमन
Ramesh|रमेश
Ranjan|रंजन
Ravi|रवि
Rishabh|ऋषभ
Rishi|ऋषि
Ritik|रितिक
Rohan|रोहन
Rohit|रोहित
Rudra|रुद्र
Sachin|सचिन
Sagar|सागर
Sahil|साहिल
Saksham|सक्षम
Samar|समर
Sameer|समीर
Sandeep|संदीप
Sanjay|संजय
Sanket|संकेत
Santosh|संतोष
Sarthak|सार्थक
Satish|सतीश
Saurabh|सौरभ
Shailesh|शैलेश
Shankar|शंकर
Sharad|शरद
Shashank|शशांक
Shubham|शुभम
Siddhant|सिद्धांत
Siddharth|सिद्धार्थ
Sohan|सोहन
Sohail|सोहेल
Subhash|सुभाष
Sudhir|सुधीर
Sujit|सुजीत
Sumit|सुमित
Sunil|सुनील
Suraj|सूरज
Suresh|सुरेश
Surya|सूर्य
Tanmay|तन्मय
Tarun|तरुण
Tejas|तेजस
Tushar|तुषार
Uday|उदय
Ujjwal|उज्ज्वल
Umesh|उमेश
Utkarsh|उत्कर्ष
Vaibhav|वैभव
Varun|वरुण
Vedant|वेदांत
Veer|वीर
Vijay|विजय
Vikas|विकास
Vikram|विक्रम
Vinay|विनय
Vineet|विनीत
Vinod|विनोद
Vishal|विशाल
Vivaan|विवान
Vivek|विवेक
Yash|यश
Yuvraj|युवराज
Zaid|ज़ैद
Zeeshan|ज़ीशान
Aadya|आद्या
Aarti|आरती
Aditi|आदिति
Advika|अद्विका
Aishwarya|ऐश्वर्या
Akanksha|आकांक्षा
Akshara|अक्षरा
Alka|अलका
Amrita|अमृता
Ananya|अनन्या
Anjali|अंजलि
Anju|अंजू
Ankita|अंकिता
Antara|अंतरा
Anupama|अनुपमा
Anushka|अनुष्का
Aparna|अपर्णा
Archana|अर्चना
Arpita|अर्पिता
Asha|आशा
Ashwini|अश्विनी
Avni|अवनी
Ayushi|आयुषी
Bhavna|भावना
Bhumika|भूमिका
Bina|बीना
Charu|चारु
Chhavi|छवि
Deepa|दीपा
Deepika|दीपिका
Devika|देविका
Diksha|दीक्षा
Divya|दिव्या
Ekta|एकता
Gauri|गौरी
Gayatri|गायत्री
Geeta|गीता
Gitanjali|गीतांजलि
Harshita|हर्षिता
Heena|हीना
Hema|हेमा
Himani|हिमानी
Isha|ईशा
Ishita|इशिता
Janaki|जानकी
Janvi|जानवी
Jaya|जया
Jyoti|ज्योति
Kajal|काजल
Kalpana|कल्पना
Kanika|कनिका
Karishma|करिश्मा
Kavita|कविता
Kavya|काव्या
Khushi|खुशी
Kirti|कीर्ति
Kritika|कृतिका
Kshama|क्षमा
Lakshmi|लक्ष्मी
Lata|लता
Lavanya|लावण्या
Leela|लीला
Madhuri|माधुरी
Mahima|महिमा
Malini|मालिनी
Mamta|ममता
Manisha|मनीषा
Mansi|मानसी
Meenakshi|मीनाक्षी
Meera|मीरा
Megha|मेघा
Mira|मिरा
Mitali|मिताली
Mohini|मोहिनी
Monika|मोनिका
Muskan|मुस्कान
Naina|नैना
Namrata|नम्रता
Nandini|नंदिनी
Navya|नव्या
Neelam|नीलम
Neetu|नीतू
Neha|नेहा
Nidhi|निधि
Nikita|निकिता
Nirmala|निर्मला
Nisha|निशा
Nivedita|निवेदिता
Pallavi|पल्लवी
Parul|पारुल
Payal|पायल
Pooja|पूजा
Poonam|पूनम
Prachi|प्राची
Pragati|प्रगति
Pratiksha|प्रतीक्षा
Preeti|प्रीति
Priya|प्रिया
Priyanka|प्रियंका
Puja|पूजा
Radha|राधा
Rani|रानी
Rashmi|रश्मि
Rasika|रसिका
Reema|रीमा
Rekha|रेखा
Renuka|रेणुका
Reshma|रेश्मा
Rhea|रिया
Riddhi|ऋद्धि
Riya|रिया
Ruchi|रुचि
Rupali|रूपाली
Sakshi|साक्षी
Saloni|सलोनी
Sangeeta|संगीता
Sanjana|संजना
Sarita|सरिता
Sarla|सरला
Savita|सविता
Seema|सीमा
Shalini|शालिनी
Shanti|शांति
Sharda|शारदा
Sheetal|शीतल
Shikha|शिखा
Shilpa|शिल्पा
Shivani|शिवानी
Shobha|शोभा
Shraddha|श्रद्धा
Shreya|श्रेया
Shruti|श्रुति
Shweta|श्वेता
Simran|सिमरन
Sita|सीता
Smita|स्मिता
Sneha|स्नेहा
Sonal|सोनल
Sonali|सोनाली
Sonam|सोनम
Sonia|सोनिया
Srishti|सृष्टि
Sunaina|सुनैना
Sunita|सुनीता
Supriya|सुप्रिया
Surabhi|सुरभि
Sushma|सुषमा
Swati|स्वाति
Tanvi|तन्वी
Tara|तारा
Tanya|तन्या
Tanishka|तनिष्का
Trisha|त्रिशा
Tulsi|तुलसी
Trupti|तृप्ति
Uma|उमा
Unnati|उन्नति
Urvashi|उर्वशी
Usha|उषा
Vaishali|वैशाली
Vandana|वंदना
Varsha|वर्षा
Vedika|वेदिका
Veena|वीणा
Vibha|विभा
Vidya|विद्या
Vinita|विनीता
Vishakha|विशाखा
Yamini|यामिनी
Yashoda|यशोदा
Yogita|योगिता
Zara|ज़ारा
Zoya|ज़ोया
`.trim().split('\n').map((line) => line.split('|') as [string, string])

  const UNIQUE = [...new Map(NAME_PAIRS.map(([latin, dev]) => [latin, [latin, dev] as [string, string]])).values()]
  it('hides at least 98% of the common Indian first names in both directions (300 or more pairs)', () => {
    expect(UNIQUE.length).toBeGreaterThanOrEqual(300)
    const failed: string[] = []
    for (const [latin, dev] of UNIQUE) if (!hidesBothWays(latin, dev)) failed.push(`${latin}/${dev}`)
    const ratio = (UNIQUE.length - failed.length) / UNIQUE.length
    process.stdout.write(`\nfirst names: ${String(UNIQUE.length - failed.length)}/${String(UNIQUE.length)} both ways; failed: ${JSON.stringify(failed)}\n`)
    expect(ratio).toBeGreaterThanOrEqual(0.98)
  }, 120_000)
})
