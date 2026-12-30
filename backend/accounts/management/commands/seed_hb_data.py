from datetime import time
from django.core.management.base import BaseCommand
from django.utils import timezone
from accounts.models import AdminProfile, CustomerProfile, StaffProfile, User, UserRole
from banks.models import Bank, BankBranch, BankService, BankType, ServiceCounter
from hospitals.models import Doctor, DoctorAvailability, Hospital, HospitalDepartment, HospitalType
from locations.models import Area, City, Country, State
from tokens_app.models import DigitalToken, TokenCategory, TokenStatus
from tokens_app.services import book_digital_token, transition_token

HOSPITAL_DEPARTMENTS = [
    ("General Medicine", 10),
    ("Cardiology", 15),
    ("Dermatology", 10),
    ("Orthopaedics", 12),
    ("Paediatrics", 10),
    ("Neurology", 15),
    ("Dental", 15),
    ("ENT", 10),
    ("Gynaecology", 12),
]

BANK_SERVICES = [
    ("Account Opening Enquiry", 10),
    ("Cash Deposit", 5),
    ("Cash Withdrawal", 5),
    ("Passbook Update", 4),
    ("Cheque Services", 8),
    ("ATM Services", 6),
    ("Loan Enquiry", 15),
    ("Customer Support", 10),
]

LOCATION_DATA = {
    ("Telangana", "TS"): {
        "Hyderabad": ["Madhapur", "Ameerpet", "Kukatpally", "Gachibowli", "Secunderabad", "Banjara Hills"],
        "Warangal": ["Hanamkonda", "Kazipet"],
    },
    ("Andhra Pradesh", "AP"): {
        "Vijayawada": ["Governorpet", "Benz Circle"],
        "Visakhapatnam": ["MVP Colony", "Dwaraka Nagar"],
        "Kurnool": ["Camp Area", "Nandyal Road"],
        "Tirupati": ["Air Bypass Road", "Balaji Colony"],
    },
    ("Karnataka", "KA"): {
        "Bengaluru": ["Indiranagar", "Koramangala", "MG Road", "Whitefield"],
    },
    ("Tamil Nadu", "TN"): {
        "Chennai": ["Anna Nagar", "T Nagar", "Adyar"],
    },
    ("Kerala", "KL"): {
        "Kochi": ["Edappally", "MG Road Kochi"],
    },
    ("Maharashtra", "MH"): {
        "Mumbai": ["Andheri West", "Bandra", "Dadar"],
        "Pune": ["Shivajinagar", "Hinjewadi"],
    },
}


class Command(BaseCommand):
    help = "Seed Indian locations, Hospitals, Banks, 5 role accounts, and sample tokens."

    def handle(self, *args, **options):
        india, _ = Country.objects.get_or_create(
            name="India", defaults={"code": "IN", "is_active": True}
        )
        if not india.is_active:
            india.is_active = True
            india.save(update_fields=["is_active"])
        State.objects.filter(country__isnull=True).update(country=india)

        states = {}
        cities = {}
        areas = {}
        for (st_name, st_code), city_map in LOCATION_DATA.items():
            st, _ = State.objects.get_or_create(
                name=st_name,
                defaults={"country": india, "code": st_code, "is_active": True},
            )
            st_updates = []
            if st.country_id != india.id:
                st.country = india
                st_updates.append("country")
            if not st.is_active:
                st.is_active = True
                st_updates.append("is_active")
            if st_updates:
                st.save(update_fields=st_updates)
            states[st_name] = st
            for city_name, area_list in city_map.items():
                ci, _ = City.objects.get_or_create(
                    state=st, name=city_name, defaults={"is_active": True}
                )
                if not ci.is_active:
                    ci.is_active = True
                    ci.save(update_fields=["is_active"])
                cities[(st_name, city_name)] = ci
                for ar_name in area_list:
                    ar, _ = Area.objects.get_or_create(
                        city=ci, name=ar_name, defaults={"is_active": True}
                    )
                    if not ar.is_active:
                        ar.is_active = True
                        ar.save(update_fields=["is_active"])
                    areas[(st_name, city_name, ar_name)] = ar

        # Hospitals
        hospital_specs = [
            ("Apollo Multi-Speciality Hospital", HospitalType.MULTI_SPECIALITY, "Telangana", "Hyderabad", "Madhapur", "Plot 12, Hi-Tech City Road, Madhapur"),
            ("Yashoda Hospitals Secunderabad", HospitalType.MULTI_SPECIALITY, "Telangana", "Hyderabad", "Secunderabad", "Alexander Road, Secunderabad"),
            ("Gandhi Government Hospital", HospitalType.GOVERNMENT, "Telangana", "Hyderabad", "Ameerpet", "Main Road, Ameerpet"),
            ("KIMS Private Hospital", HospitalType.PRIVATE, "Andhra Pradesh", "Vijayawada", "Governorpet", "MG Road, Governorpet"),
            ("Tirupati General Hospital", HospitalType.GENERAL, "Andhra Pradesh", "Tirupati", "Air Bypass Road", "Near Bus Stand, Tirupati"),
            ("Manipal Care Clinic", HospitalType.CLINIC, "Karnataka", "Bengaluru", "Indiranagar", "100 Feet Road, Indiranagar"),
            ("MIOT Specialty Hospital", HospitalType.MULTI_SPECIALITY, "Tamil Nadu", "Chennai", "Anna Nagar", "2nd Avenue, Anna Nagar"),
            ("Amrita Medical Centre", HospitalType.PRIVATE, "Kerala", "Kochi", "Edappally", "NH 66, Edappally"),
            ("Kokilaben City Hospital", HospitalType.MULTI_SPECIALITY, "Maharashtra", "Mumbai", "Andheri West", "Rao Saheb Achutrao Patwardhan Marg"),
        ]
        created_hospitals = []
        for idx, (name, htype, st, ci, ar, addr) in enumerate(hospital_specs):
            h, _ = Hospital.objects.get_or_create(
                name=name,
                defaults={
                    "hospital_type": htype,
                    "state": states[st],
                    "city": cities[(st, ci)],
                    "area": areas[(st, ci, ar)],
                    "address": addr,
                    "phone": f"+91 98480 100{idx:02d}",
                    "email": f"info@{name.lower().replace(' ', '')[:12]}.in",
                    "opening_time": time(8, 0),
                    "closing_time": time(20, 0),
                },
            )
            created_hospitals.append(h)
            for d_idx, (dept_name, avg_min) in enumerate(HOSPITAL_DEPARTMENTS):
                dept, _ = HospitalDepartment.objects.get_or_create(
                    hospital=h,
                    name=dept_name,
                    defaults={"avg_consultation_minutes": avg_min, "description": f"{dept_name} outpatient services"},
                )
                doc_name = f"Dr. {['Rao', 'Sharma', 'Reddy', 'Nair', 'Menon', 'Patel', 'Iyer', 'Verma', 'Kulkarni'][d_idx % 9]}"
                doc, _ = Doctor.objects.get_or_create(
                    hospital=h,
                    department=dept,
                    name=doc_name,
                    defaults={"qualification": "MBBS, MD", "experience_years": 6 + d_idx, "consultation_fee": 400},
                )
                DoctorAvailability.objects.get_or_create(
                    doctor=doc,
                    day_of_week="MON-SAT",
                    defaults={"start_time": time(9, 0), "end_time": time(17, 0), "slot_duration_minutes": avg_min, "max_tokens_per_day": 40},
                )

        # Banks
        bank_specs = [
            ("State Bank of India", BankType.PUBLIC, [
                ("Madhapur Main Branch", "SBIN0021001", "Telangana", "Hyderabad", "Madhapur", "Cyber Towers Road, Madhapur"),
                ("Ameerpet Branch", "SBIN0021002", "Telangana", "Hyderabad", "Ameerpet", "Main Road, Ameerpet"),
                ("Vijayawada Branch", "SBIN0021003", "Andhra Pradesh", "Vijayawada", "Benz Circle", "NH 16, Benz Circle"),
            ]),
            ("HDFC Bank", BankType.PRIVATE, [
                ("Gachibowli Branch", "HDFC0001201", "Telangana", "Hyderabad", "Gachibowli", "Financial District, Gachibowli"),
                ("Indiranagar Branch", "HDFC0001202", "Karnataka", "Bengaluru", "Indiranagar", "CMH Road, Indiranagar"),
                ("Anna Nagar Branch", "HDFC0001203", "Tamil Nadu", "Chennai", "Anna Nagar", "Shanthi Colony, Anna Nagar"),
            ]),
            ("Saraswat Cooperative Bank", BankType.COOPERATIVE, [
                ("Andheri West Branch", "SRCB0000301", "Maharashtra", "Mumbai", "Andheri West", "JP Road, Andheri West"),
                ("Edappally Branch", "SRCB0000302", "Kerala", "Kochi", "Edappally", "Bypass Junction, Edappally"),
            ]),
        ]
        created_banks = []
        created_branches = []
        for bname, btype, branches in bank_specs:
            bank, _ = Bank.objects.get_or_create(name=bname, defaults={"bank_type": btype})
            created_banks.append(bank)
            b_services = []
            for sname, avg_min in BANK_SERVICES:
                svc, _ = BankService.objects.get_or_create(
                    bank=bank, name=sname, defaults={"avg_service_minutes": avg_min, "description": f"{sname} desk"}
                )
                b_services.append(svc)
            for br_idx, (br_name, ifsc, st, ci, ar, addr) in enumerate(branches):
                br, _ = BankBranch.objects.get_or_create(
                    bank=bank,
                    name=br_name,
                    defaults={
                        "ifsc_code": ifsc,
                        "state": states[st],
                        "city": cities[(st, ci)],
                        "area": areas[(st, ci, ar)],
                        "address": addr,
                        "phone": f"+91 90000 200{br_idx:02d}",
                        "opening_time": time(9, 30),
                        "closing_time": time(16, 30),
                    },
                )
                created_branches.append(br)
                for c_idx in range(1, 5):
                    ServiceCounter.objects.get_or_create(
                        branch=br,
                        name=f"Counter {c_idx}",
                        defaults={"service": b_services[c_idx - 1], "is_open": True},
                    )

        # Users for all 5 roles
        def ensure_user(email, full_name, password, role, phone=""):
            u = User.objects.filter(email=email).first()
            if not u:
                u = User.objects.create_user(email=email, full_name=full_name, password=password, role=role, phone=phone)
            return u

        ensure_user("superadmin@smartqueue.in", "System Super Admin", "Admin@123", UserRole.SUPER_ADMIN, "9900000001")
        h_admin = ensure_user("hospitaladmin@smartqueue.in", "Apollo Hospital Admin", "Hospital@123", UserRole.HOSPITAL_ADMIN, "9900000002")
        AdminProfile.objects.get_or_create(user=h_admin, defaults={"designation": "Hospital Administrator", "hospital": created_hospitals[0]})

        b_admin = ensure_user("bankadmin@smartqueue.in", "SBI Bank Admin", "Bank@123", UserRole.BANK_ADMIN, "9900000003")
        AdminProfile.objects.get_or_create(user=b_admin, defaults={"designation": "Bank Branch Manager", "bank": created_banks[0]})

        h_staff = ensure_user("hstaff@smartqueue.in", "Hospital Queue Staff", "Staff@123", UserRole.STAFF, "9900000004")
        StaffProfile.objects.get_or_create(
            user=h_staff,
            defaults={
                "staff_type": "HOSPITAL",
                "employee_id": "HSP-101",
                "hospital": created_hospitals[0],
                "department": created_hospitals[0].departments.first(),
            },
        )

        b_staff = ensure_user("bstaff@smartqueue.in", "Bank Counter Staff", "Staff@123", UserRole.STAFF, "9900000005")
        StaffProfile.objects.get_or_create(
            user=b_staff,
            defaults={
                "staff_type": "BANK",
                "employee_id": "BNK-201",
                "bank_branch": created_branches[0],
                "service_counter": created_branches[0].counters.first(),
            },
        )

        cust = ensure_user("customer@smartqueue.in", "Arjun Reddy", "Customer@123", UserRole.CUSTOMER, "9876543210")
        CustomerProfile.objects.get_or_create(user=cust)

        # Sample tokens if none exist
        if DigitalToken.objects.count() == 0:
            today = timezone.localdate()
            h0 = created_hospitals[0]
            dept0 = h0.departments.filter(name="Cardiology").first()
            doc0 = dept0.doctors.first()
            t1 = book_digital_token(cust, TokenCategory.HOSPITAL, today, "10:00 AM - 10:30 AM", hospital=h0, department=dept0, doctor=doc0)
            transition_token(t1, TokenStatus.SERVING, h_staff, "Patient inside cabin")

            cust2 = ensure_user("priya@smartqueue.in", "Priya Sharma", "Customer@123", UserRole.CUSTOMER, "9876501234")
            CustomerProfile.objects.get_or_create(user=cust2)
            book_digital_token(cust2, TokenCategory.HOSPITAL, today, "10:30 AM - 11:00 AM", hospital=h0, department=dept0, doctor=doc0)

            br0 = created_branches[0]
            svc0 = br0.bank.services.filter(name="Cash Deposit").first()
            cnt0 = br0.counters.first()
            b1 = book_digital_token(cust, TokenCategory.BANK, today, "10:00 AM - 10:30 AM", bank_branch=br0, bank_service=svc0, service_counter=cnt0)
            transition_token(b1, TokenStatus.CALLED, b_staff, "Called to Counter 1")
            book_digital_token(cust2, TokenCategory.BANK, today, "10:30 AM - 11:00 AM", bank_branch=br0, bank_service=svc0, service_counter=cnt0)

        self.stdout.write(self.style.SUCCESS("Seed complete! Hospitals, Banks, Locations, 5 roles, and sample tokens ready."))
