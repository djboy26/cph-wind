import json
X="""Kamuzu Central Hospital|central|Gov|33.785|-13.977
Queen Elizabeth Central Hospital|central|Gov|35.021|-15.803
Zomba Central Hospital|central|Gov|35.313|-15.400
Mzuzu Central Hospital|central|Gov|33.997|-11.427
Kasungu District Hospital|district|Gov|33.480|-13.036
Nkhotakota District Hospital|district|Gov|34.278|-12.924
Ntchisi District Hospital|district|Gov|33.919|-13.358|town
Dowa District Hospital|district|Gov|33.937|-13.655
Salima District Hospital|district|Gov|34.456|-13.784
Dedza District Hospital|district|Gov|34.336|-14.386
Bwaila Hospital, Lilongwe|district|Gov|33.774|-13.992
Mchinji District Hospital|district|Gov|32.888|-13.800
Ntcheu District Hospital|district|Gov|34.639|-14.817
Chitipa District Hospital|district|Gov|33.266|-9.702
Karonga District Hospital|district|Gov|33.915|-9.952
Mzimba District Hospital|district|Gov|33.592|-11.898
Nkhata Bay District Hospital|district|Gov|34.255|-11.609
Rumphi District Hospital|district|Gov|33.854|-11.018
Balaka District Hospital|district|Gov|34.950|-14.985
Machinga District Hospital|district|Gov|35.226|-15.062
Mangochi District Hospital|district|Gov|35.265|-14.482
Mulanje District Hospital|district|Gov|35.508|-16.026
Chikwawa District Hospital|district|Gov|34.792|-16.024
Chiradzulu District Hospital|district|Gov|35.175|-15.710
Mwanza District Hospital|district|Gov|34.523|-15.609|town
Neno District Hospital|district|Gov|34.652|-15.387|town
Nsanje District Hospital|district|Gov|35.260|-16.918
Thyolo District Hospital|district|Gov|35.147|-16.069
Mponela Rural Hospital|rural|Gov|33.737|-13.531
Kaluluma Rural Hospital|rural|Gov|33.519|-12.582|town
Dwambazi Rural Hospital|rural|Gov|33.992|-12.234
Kabudula Community Hospital|rural|Gov|33.449|-13.819
Mitundu Community Hospital|rural|Gov|33.779|-14.249|town
Chilumba Rural Hospital|rural|Gov|34.256|-10.434|town
Kaporo Rural Hospital|rural|Gov|33.876|-9.765|town
Euthini Rural Hospital|rural|Gov|33.427|-11.451|town
Chintheche Rural Hospital|rural|Gov|34.169|-11.826
Bolero Rural Hospital|rural|Gov|33.741|-10.981|town
Monkey Bay Community Hospital|rural|Gov|34.915|-14.083|town
Domasi Rural Hospital|rural|Gov|35.399|-15.281
Ngabu Rural Hospital|rural|Gov|34.887|-16.458|town
Lisungwi Community Hospital|rural|Gov|34.776|-15.437
Thekerani Rural Hospital|rural|Gov|35.205|-16.323|town
Madisi Mission Hospital|mission|CHAM|33.608|-13.407
Mtengowanthenga Hospital|mission|CHAM|33.776|-13.671
Nkhamenya Hospital|mission|CHAM|33.514|-12.567|town
St Anne's Hospital, Nkhotakota|mission|CHAM|34.296|-12.927
Mua Mission Hospital|mission|CHAM|34.510|-14.282
Nkhoma Mission Hospital|mission|CHAM|34.106|-14.040
St Gabriel's Hospital, Namitete|mission|CHAM|33.348|-13.986
Daeyang Luke Hospital|mission|CHAM|33.809|-13.876
Likuni Mission Hospital|mission|CHAM|33.709|-14.027
St Peter's Hospital, Likoma|mission|CHAM|34.734|-12.066|town
Ekwendeni Mission Hospital|mission|CHAM|33.883|-11.371
St John's Hospital, Mzuzu|mission|CHAM|34.028|-11.452
Embangweni Mission Hospital|mission|CHAM|33.477|-12.137
Katete Community Hospital|mission|CHAM|33.613|-12.347|town
David Gordon Memorial Hospital, Livingstonia|mission|CHAM|34.111|-10.604
St Martin's Hospital, Malindi|mission|CHAM|35.272|-14.460|unsure
Mulanje Mission Hospital|mission|CHAM|35.464|-16.021
Holy Family Hospital, Phalombe|mission|CHAM|35.619|-15.825
Mlambe Hospital, Lunzu|mission|CHAM|35.017|-15.644
Blantyre Adventist Hospital|mission|CHAM|35.003|-15.782
Montfort Hospital, Nchalo|mission|CHAM|34.868|-16.257
St Joseph's Hospital, Nguludi|mission|CHAM|35.158|-15.832
Trinity Hospital, Muona|mission|CHAM|35.172|-16.419
Malamulo Hospital, Makwasa|mission|CHAM|35.110|-16.171""".split('\n')
o=[]
for l in X:
    p=l.split('|'); o.append([p[0],p[1],p[2],float(p[3]),float(p[4]),p[5] if len(p)>5 else ''])
json.dump(o,open('hosp.json','w')); print(len(o))
