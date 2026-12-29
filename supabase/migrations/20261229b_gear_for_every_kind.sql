-- 29 Dec (Grant): workers say what they bring for every kind of work, not only labour: a barber's own clippers,
-- a trainer's home gym, a groomer's van, a labourer's spades and picks. Admin edits these in Skills.
with g(cat, names) as (values
 ('General labour', array['Steel cap boots','Shovels, spades and picks','Wheelbarrow','Ute','Trailer']),
 ('Warehouse and stocktake', array['Steel cap boots','Forklift licence card','Own car']),
 ('Barbers and hair', array['Own clippers and kit','Mobile barber chair','I come to you']),
 ('Beauty', array['Own kit','Beauty bed or table','I come to you']),
 ('Make-up artists', array['Own make-up kit','Ring light','I come to you']),
 ('Personal training', array['Own weights and gear','Boxing pads and gloves','Home or private gym','I come to you']),
 ('Sports coaching', array['Own balls and gear','Court or field booked','I come to you']),
 ('Martial arts lessons', array['Pads and mats','Own studio space']),
 ('Cooking and catering', array['Own cooking gear','Portable BBQ','Food van or trailer','Commercial kitchen']),
 ('Bakers and cakes', array['Commercial kitchen','Delivery car']),
 ('Bike repairs', array['Bike tools','Bike stand','Van to pick up bikes','I come to you']),
 ('Dog training and grooming', array['Grooming van','Grooming kit','Car for pet transport']),
 ('Pets', array['Leads and poo bags','Fenced yard at my place']),
 ('House sitting', array['Own car']),
 ('Photos and video', array['Camera','Drone','Lighting kit','Microphones']),
 ('Music lessons', array['Own instruments','Studio space','I come to you']),
 ('Swimming lessons', array['Pool at my place','I come to you']),
 ('Driving lessons', array['Dual-control car','Automatic car','Manual car']),
 ('Dance lessons', array['Studio space','Speaker']),
 ('Art lessons', array['Art supplies','Pottery wheel and kiln']),
 ('Tutoring', array['Laptop for online lessons','I come to you']),
 ('Entertainment', array['PA speaker','DJ gear','Lighting']),
 ('Event set-up and AV', array['PA system','Lighting gear','Ute or van','Trailer']),
 ('Alterations and sewing', array['Sewing machine','Overlocker']),
 ('Phone and electronics repair', array['Repair tools','Spare parts on hand','I come to you']),
 ('Knife and tool sharpening', array['Sharpening gear','I come to you']),
 ('Couriers', array['Car','Van','Ute','Motorbike or scooter']),
 ('Pick-up and delivery', array['Car','Ute','Van','Trailer','Trolley and straps']),
 ('Hospitality staff', array['Own black uniform','RSA card']),
 ('Promo and event staff', array['Own car']),
 ('Babysitting and nannies', array['Own car','Car seat']),
 ('Help for older people', array['Own car']),
 ('Decluttering and organising', array['Ute or van for donations']),
 ('Laundry and ironing', array['Iron and board','Washer and dryer at my place']),
 ('Christmas lights and decorating', array['Ladder','Extension leads']),
 ('Balloons and party decorating', array['Balloon pump','Own car']),
 ('Florists', array['Delivery car']),
 ('Weddings', array['PA speaker and microphone']),
 ('Furniture repair', array['Power tools','Ute or van'])
), rows as (
 select c.id cat_id, n, ord, coalesce((select max(sort) from skills where category_id=c.id),0) base
 from g join categories c on c.name=g.cat cross join unnest(g.names) with ordinality u(n, ord)
)
insert into skills(category_id, kind, name, sort)
select cat_id, 'gear', n, base + ord from rows r
where not exists (select 1 from skills s where s.category_id=r.cat_id and lower(s.name)=lower(r.n));
