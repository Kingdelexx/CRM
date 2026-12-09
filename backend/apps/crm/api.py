from typing import List, Optional
from uuid import UUID
import json
import quopri
import urllib.parse
from django.utils import timezone
from datetime import date, datetime, timedelta, timezone as dt_timezone
import re
from django.db import transaction
from django.db.models import Q, Sum, Value, CharField
from django.db.models.functions import Concat, Cast
from ninja import Router, File, UploadedFile
from ninja.errors import HttpError
from ninja.pagination import paginate, LimitOffsetPagination
from ninja_jwt.authentication import JWTAuth

from apps.accounts.models import User, Organization
from apps.planning.models import Task, Activity
from .models import (
    Company, Stage, Contact, Deal, Project, LeadLifecycleRule, CustomerList, CustomModule, CustomModuleRecord,
    Pipeline, CustomFieldDefinition, Report, EmailAccount, WhatsAppAccount, WhatsAppConversation, WhatsAppMessage,
    AutomationRule, Notification, NotificationPreference, ApprovalWorkflow, ApprovalRequest, Document, Invoice, Receipt, Shipment, DailyManifest, ShipmentEscalation,
    CSRReport, PerformanceScorecard
)
from .schemas import (
    CompanySchema, CompanyCreateSchema,
    StageSchema, StageCreateSchema,
    ContactSchema, ContactCreateSchema, BulkContactImportSchema, BulkContactImportItem,
    DealSchema, DealCreateSchema,
    ProjectSchema, ProjectCreateSchema,
    OrganizationLifecycleSettingsSchema,
    LeadLifecycleRuleSchema, LeadLifecycleRuleCreateSchema,
    CustomerListSchema, CustomerListCreateSchema,
    CustomModuleSchema, CustomModuleCreateSchema,
    CustomModuleRecordSchema,
    PipelineSchema, PipelineCreateSchema,
    CustomFieldDefinitionSchema, CustomFieldDefinitionCreateSchema,
    ReportSchema, ReportCreateSchema,
    EmailAccountSchema, EmailAccountCreateSchema,
    WhatsAppAccountSchema, WhatsAppAccountCreateSchema,
    WhatsAppConversationSchema, WhatsAppMessageSchema,
    AutomationRuleSchema, AutomationRuleCreateSchema,
    NotificationSchema, NotificationPreferenceSchema,
    ApprovalWorkflowSchema, ApprovalWorkflowCreateSchema,
    ApprovalRequestSchema, ApprovalRequestCreateSchema,
    DocumentSchema, DocumentCreateSchema,
    InvoiceSchema, InvoiceCreateSchema,
    ReceiptSchema, ReceiptCreateSchema,
    ShipmentSchema, ShipmentCreateSchema, DailyManifestSchema, DailyManifestItemSchema, DailyManifestLookupResponseSchema,
    ShipmentEscalationSchema, ShipmentEscalationCreateSchema,
    CSRReportSchema, CSRReportCreateSchema,
    PerformanceScorecardSchema, PerformanceScorecardCreateSchema,
    TrackingTimelineEventSchema, PublicTrackingResponseSchema
)

# Route instances initialized with JWT Auth
companies_router = Router(auth=JWTAuth())
stages_router = Router(auth=JWTAuth())
contacts_router = Router(auth=JWTAuth())
deals_router = Router(auth=JWTAuth())
projects_router = Router(auth=JWTAuth())
settings_router = Router(auth=JWTAuth())
customer_lists_router = Router(auth=JWTAuth())
custom_modules_router = Router(auth=JWTAuth())
pipelines_router = Router(auth=JWTAuth())
reports_router = Router(auth=JWTAuth())
emails_router = Router(auth=JWTAuth())
whatsapp_router = Router(auth=JWTAuth())
automations_router = Router(auth=JWTAuth())
notifications_router = Router(auth=JWTAuth())
approvals_router = Router(auth=JWTAuth())
calendar_router = Router(auth=JWTAuth())
documents_router = Router(auth=JWTAuth())
invoices_router = Router(auth=JWTAuth())
receipts_router = Router(auth=JWTAuth())
shipments_router = Router(auth=JWTAuth())
shipment_escalations_router = Router(auth=JWTAuth())
csr_reports_router = Router(auth=JWTAuth())
performance_scorecards_router = Router(auth=JWTAuth())
tracking_router = Router(auth=None)
search_router = Router(auth=JWTAuth())



# Helper: check user belongs to organization
def check_tenant(request_user, obj):
    if obj.organization_id != request_user.organization_id:
        raise HttpError(403, "Access Denied: Object belongs to a different organization.")

def _extract_search_date_terms(term: str) -> List[str]:
    dates = []
    cleaned = str(term).strip()
    m = re.search(r'(\d{1,4})[/\-.](\d{1,2})[/\-.](\d{2,4})', cleaned)
    if m:
        p1, p2, p3 = m.group(1), m.group(2), m.group(3)
        if len(p1) == 4:
            try:
                dates.append(f"{p1}-{int(p2):02d}-{int(p3):02d}")
            except Exception:
                pass
        elif len(p3) == 4:
            try:
                dates.append(f"{p3}-{int(p2):02d}-{int(p1):02d}")
                dates.append(f"{p3}-{int(p1):02d}-{int(p2):02d}")
            except Exception:
                pass
    months = {
        'jan': '01', 'feb': '02', 'mar': '03', 'apr': '04', 'may': '05', 'jun': '06',
        'jul': '07', 'aug': '08', 'sep': '09', 'oct': '10', 'nov': '11', 'dec': '12'
    }
    term_lower = cleaned.lower()
    for m_name, m_num in months.items():
        if m_name in term_lower:
            day_match = re.search(r'\b(\d{1,2})\b', cleaned)
            if day_match:
                try:
                    d = int(day_match.group(1))
                    if 1 <= d <= 31:
                        dates.append(f"-{m_num}-{d:02d}")
                except Exception:
                    pass
            dates.append(f"-{m_num}-")
    return list(set(dates))

# ----------------- COMPANIES API -----------------

@companies_router.get("", response=List[CompanySchema])
@companies_router.get("/", response=List[CompanySchema])
@paginate(LimitOffsetPagination)
def list_companies(request, search: Optional[str] = None, industry: Optional[str] = None, ordering: str = '-created_at'):
    qs = Company.objects.filter(organization=request.user.organization)
    
    if search:
        qs = qs.filter(Q(name__icontains=search) | Q(domain__icontains=search))
    if industry:
        qs = qs.filter(industry__iexact=industry)
        
    # Ordering validation
    allowed_orderings = ['name', '-name', 'created_at', '-created_at', 'annual_revenue', '-annual_revenue']
    if ordering in allowed_orderings:
        qs = qs.order_by(ordering)
    return qs

@companies_router.get("/{id}", response=CompanySchema)
@companies_router.get("/{id}/", response=CompanySchema)
def get_company(request, id: UUID):
    company = Company.objects.filter(id=id, organization=request.user.organization).first()
    if not company:
        raise HttpError(404, "Company not found.")
    return company

@companies_router.post("", response={201: CompanySchema})
@companies_router.post("/", response={201: CompanySchema})
def create_company(request, data: CompanyCreateSchema):
    company = Company.objects.create(
        organization=request.user.organization,
        **data.dict()
    )
    return 201, company

@companies_router.put("/{id}", response=CompanySchema)
@companies_router.put("/{id}/", response=CompanySchema)
def update_company(request, id: UUID, data: CompanyCreateSchema):
    company = Company.objects.filter(id=id, organization=request.user.organization).first()
    if not company:
        raise HttpError(404, "Company not found.")
        
    for attr, val in data.dict().items():
        setattr(company, attr, val)
    company.save()
    return company

@companies_router.delete("/{id}", response={204: None})
@companies_router.delete("/{id}/", response={204: None})
def delete_company(request, id: UUID):
    company = Company.objects.filter(id=id, organization=request.user.organization).first()
    if not company:
        raise HttpError(404, "Company not found.")
    company.delete()
    return 204, None


# ----------------- STAGES API -----------------

@stages_router.get("", response=List[StageSchema])
@stages_router.get("/", response=List[StageSchema])
def list_stages(request, pipeline_type: Optional[str] = 'SALES'):
    return Stage.objects.filter(organization=request.user.organization, pipeline_type=pipeline_type)

@stages_router.get("/{id}", response=StageSchema)
@stages_router.get("/{id}/", response=StageSchema)
def get_stage(request, id: UUID):
    stage = Stage.objects.filter(id=id, organization=request.user.organization).first()
    if not stage:
        raise HttpError(404, "Stage not found.")
    return stage

@stages_router.post("", response={201: StageSchema})
@stages_router.post("/", response={201: StageSchema})
def create_stage(request, data: StageCreateSchema):
    # Only Admin can create pipeline stages
    if request.user.role != User.ADMIN:
        raise HttpError(403, "Permission Denied: Only Administrators can create stages.")
        
    stage = Stage.objects.create(
        organization=request.user.organization,
        **data.dict()
    )
    return 201, stage

@stages_router.put("/{id}", response=StageSchema)
@stages_router.put("/{id}/", response=StageSchema)
def update_stage(request, id: UUID, data: StageCreateSchema):
    if request.user.role != User.ADMIN:
        raise HttpError(403, "Permission Denied: Only Administrators can edit stages.")
        
    stage = Stage.objects.filter(id=id, organization=request.user.organization).first()
    if not stage:
        raise HttpError(404, "Stage not found.")
        
    for attr, val in data.dict().items():
        setattr(stage, attr, val)
    stage.save()
    return stage

@stages_router.delete("/{id}", response={204: None})
@stages_router.delete("/{id}/", response={204: None})
def delete_stage(request, id: UUID):
    if request.user.role != User.ADMIN:
        raise HttpError(403, "Permission Denied: Only Administrators can delete stages.")
        
    stage = Stage.objects.filter(id=id, organization=request.user.organization).first()
    if not stage:
        raise HttpError(404, "Stage not found.")
        
    # Prevent deletion if active deals are in this stage
    if Deal.objects.filter(stage=stage).exists():
        raise HttpError(400, "Cannot delete stage because it contains active deals.")
        
    stage.delete()
    return 204, None


# ----------------- CONTACTS API -----------------

@contacts_router.get("", response=List[ContactSchema])
@contacts_router.get("/", response=List[ContactSchema])
@paginate(LimitOffsetPagination)
def list_contacts(
    request, 
    search: Optional[str] = None, 
    company_id: Optional[UUID] = None,
    status: Optional[str] = None, 
    assigned_to_id: Optional[UUID] = None,
    ordering: str = '-created_at'
):
    qs = Contact.objects.filter(organization=request.user.organization).select_related('company', 'assigned_to')
    
    if search:
        search_term = str(search).strip()
        qs = qs.annotate(
            full_name=Concat('first_name', Value(' '), 'last_name', output_field=CharField()),
            rev_full_name=Concat('last_name', Value(' '), 'first_name', output_field=CharField()),
        )
        base_filter = (
            Q(first_name__icontains=search_term) | 
            Q(last_name__icontains=search_term) | 
            Q(full_name__icontains=search_term) |
            Q(rev_full_name__icontains=search_term) |
            Q(email__icontains=search_term) |
            Q(phone__icontains=search_term) |
            Q(whatsapp_number__icontains=search_term) |
            Q(address__icontains=search_term) |
            Q(job_title__icontains=search_term) |
            Q(company__name__icontains=search_term) |
            Q(notes__icontains=search_term)
        )
        tokens = search_term.split()
        if len(tokens) > 1:
            token_q = Q()
            for t in tokens:
                token_q &= (
                    Q(first_name__icontains=t) |
                    Q(last_name__icontains=t) |
                    Q(email__icontains=t) |
                    Q(phone__icontains=t) |
                    Q(whatsapp_number__icontains=t) |
                    Q(address__icontains=t) |
                    Q(company__name__icontains=t)
                )
            base_filter |= token_q
            
        digits = re.sub(r'\D', '', search_term)
        if len(digits) >= 4:
            base_filter |= Q(phone__icontains=digits) | Q(whatsapp_number__icontains=digits)

        qs = qs.filter(base_filter)
    if company_id:
        qs = qs.filter(company_id=company_id)
    if status:
        qs = qs.filter(status=status)
    if assigned_to_id:
        qs = qs.filter(assigned_to_id=assigned_to_id)
        
    allowed_orderings = ['first_name', '-first_name', 'last_name', '-last_name', 'created_at', '-created_at']
    if ordering in allowed_orderings:
        qs = qs.order_by(ordering)
    return qs


@contacts_router.post("/import", response={201: dict})
@contacts_router.post("/import/", response={201: dict})
def import_contacts(request, data: BulkContactImportSchema):
    org = request.user.organization
    created_count = 0
    skipped_count = 0
    errors = []

    default_assigned_to = None
    if data.assigned_to_id:
        default_assigned_to = User.objects.filter(id=data.assigned_to_id, organization=org).first()

    default_status = data.status or 'LEAD'

    with transaction.atomic():
        for idx, item in enumerate(data.contacts):
            try:
                first_name = (item.first_name or '').strip()
                last_name = (item.last_name or '').strip() or '.'
                email = (item.email or '').strip()
                phone = (item.phone or '').strip()

                if not first_name:
                    first_name = "Contact"

                if not data.bypass_duplicates:
                    dup_query = Q(first_name__iexact=first_name, last_name__iexact=last_name)
                    if email:
                        dup_query |= Q(email__iexact=email)
                    if phone:
                        dup_query |= Q(phone=phone)

                    if Contact.objects.filter(dup_query, organization=org).exists():
                        skipped_count += 1
                        continue

                company = None
                if item.company_name:
                    company, _ = Company.objects.get_or_create(
                        name=item.company_name.strip(),
                        organization=org
                    )

                assigned_to = default_assigned_to
                if item.assigned_to_id:
                    u = User.objects.filter(id=item.assigned_to_id, organization=org).first()
                    if u:
                        assigned_to = u

                Contact.objects.create(
                    organization=org,
                    first_name=first_name,
                    last_name=last_name,
                    email=email,
                    phone=phone,
                    job_title=item.job_title or None,
                    address=item.address or None,
                    status=item.status or default_status,
                    company=company,
                    assigned_to=assigned_to
                )
                created_count += 1
            except Exception as e:
                errors.append(f"Contact {idx + 1}: {str(e)}")

    return 201, {
        "success": True,
        "created_count": created_count,
        "skipped_count": skipped_count,
        "errors": errors
    }


@contacts_router.post("/import-vcf", response={201: dict})
@contacts_router.post("/import-vcf/", response={201: dict})
def import_vcf_file(
    request,
    file: UploadedFile = File(...),
    status: Optional[str] = 'LEAD',
    assigned_to_id: Optional[UUID] = None,
    bypass_duplicates: Optional[bool] = True
):
    try:
        content = file.read().decode('utf-8', errors='ignore')
    except Exception as e:
        raise HttpError(400, f"Unable to read VCF file: {str(e)}")

    parsed_cards = parse_vcf_content(content)
    if not parsed_cards:
        raise HttpError(400, "No valid vCard contacts found in the uploaded VCF file.")

    import_schema = BulkContactImportSchema(
        contacts=[
            BulkContactImportItem(
                first_name=c['first_name'],
                last_name=c['last_name'],
                email=c['email'],
                phone=c['phone'],
                job_title=c['job_title'],
                address=c['address'],
                company_name=c['company_name'],
                status=status,
                assigned_to_id=assigned_to_id
            )
            for c in parsed_cards
        ],
        status=status,
        assigned_to_id=assigned_to_id,
        bypass_duplicates=bypass_duplicates
    )

    return import_contacts(request, import_schema)


@contacts_router.get("/{id}", response=ContactSchema)
@contacts_router.get("/{id}/", response=ContactSchema)
def get_contact(request, id: UUID):
    contact = Contact.objects.filter(id=id, organization=request.user.organization).select_related('company', 'assigned_to').first()
    if not contact:
        raise HttpError(404, "Contact not found.")
    return contact

@contacts_router.post("", response={201: ContactSchema})
@contacts_router.post("/", response={201: ContactSchema})
def create_contact(request, data: ContactCreateSchema, bypass_duplicate_check: Optional[bool] = False):
    payload = data.dict()
    company_id = payload.pop('company_id', None)
    assigned_to_id = payload.pop('assigned_to_id', None)
    custom_fields = payload.pop('custom_fields', None) or {}

    if not bypass_duplicate_check:
        first_name = payload.get('first_name')
        last_name = payload.get('last_name')
        email = payload.get('email')
        phone = payload.get('phone')
        
        dup_query = Q(first_name__iexact=first_name, last_name__iexact=last_name)
        if email:
            dup_query |= Q(email__iexact=email)
        if phone:
            dup_query |= Q(phone=phone)
            
        candidates = Contact.objects.filter(dup_query, organization=request.user.organization)
        if candidates.exists():
            candidates_list = [
                {
                    "id": str(c.id),
                    "first_name": c.first_name,
                    "last_name": c.last_name,
                    "email": c.email,
                    "phone": c.phone,
                    "status": c.status
                }
                for c in candidates
            ]
            raise HttpError(409, f"DUPLICATE_DETECTED|{json.dumps(candidates_list)}")
    
    # Verify relations belong to same org if provided
    company = None
    if company_id:
        company = Company.objects.filter(id=company_id, organization=request.user.organization).first()
        if not company:
            raise HttpError(400, "Invalid Company ID.")
            
    assigned_to = None
    if assigned_to_id:
        assigned_to = User.objects.filter(id=assigned_to_id, organization=request.user.organization).first()
        if not assigned_to:
            raise HttpError(400, "Invalid Assigned User ID.")

    contact = Contact.objects.create(
        organization=request.user.organization,
        company=company,
        assigned_to=assigned_to,
        custom_fields=custom_fields,
        **payload
    )
    return 201, contact


def parse_vcf_content(vcf_text: str) -> List[dict]:
    # 1. Strip UTF-8 BOM
    cleaned = vcf_text.lstrip('\ufeff')
    # 2. Unfold folded lines
    unfolded = cleaned.replace('\r\n ', '').replace('\r\n\t', '').replace('\n ', '').replace('\n\t', '')
    lines = unfolded.splitlines()

    cards = []
    current_card = None
    raw_fn = None
    raw_n = None

    for line in lines:
        line = line.strip()
        if not line:
            continue

        if 'BEGIN:VCARD' in line.upper():
            current_card = {
                'first_name': '',
                'last_name': '',
                'email': '',
                'phone': '',
                'job_title': '',
                'company_name': '',
                'address': ''
            }
            raw_fn = None
            raw_n = None
            continue

        if 'END:VCARD' in line.upper():
            if current_card:
                if raw_fn:
                    parts = raw_fn.strip().split()
                    current_card['first_name'] = parts[0] if parts else ''
                    current_card['last_name'] = ' '.join(parts[1:]) if len(parts) > 1 else '.'
                elif raw_n:
                    parts = raw_n.split(';')
                    surname = parts[0].strip() if len(parts) > 0 else ''
                    given_name = parts[1].strip() if len(parts) > 1 else ''
                    current_card['first_name'] = given_name or surname or ''
                    current_card['last_name'] = surname if given_name else '.'

                if not current_card['first_name'] and not current_card['last_name']:
                    if current_card['company_name']:
                        current_card['first_name'] = current_card['company_name']
                        current_card['last_name'] = '.'
                    elif current_card['phone']:
                        current_card['first_name'] = current_card['phone']
                        current_card['last_name'] = '.'
                    elif current_card['email']:
                        current_card['first_name'] = current_card['email'].split('@')[0]
                        current_card['last_name'] = '.'
                    else:
                        current_card['first_name'] = 'Unknown'
                        current_card['last_name'] = 'Contact'
                elif not current_card['first_name']:
                    current_card['first_name'] = current_card['last_name'] or 'Contact'
                    current_card['last_name'] = '.'
                elif not current_card['last_name']:
                    current_card['last_name'] = '.'

                cards.append(current_card)
            current_card = None
            continue

        if not current_card or ':' not in line:
            continue

        colon_idx = line.find(':')
        key_part = line[:colon_idx].upper()
        val_part = line[colon_idx + 1:].strip()

        # Handle Quoted-Printable decoding
        if 'ENCODING=QUOTED-PRINTABLE' in key_part or 'ENCODING=B' in key_part:
            try:
                val_part = quopri.decodestring(val_part.encode('utf-8')).decode('utf-8', errors='ignore')
            except Exception:
                pass

        # Strip item prefixes like ITEM1.TEL -> TEL, ITEM2.EMAIL -> EMAIL
        primary_key_spec = key_part.split(';')[0]
        key_name = primary_key_spec.split('.')[-1] if '.' in primary_key_spec else primary_key_spec

        if key_name == 'FN':
            raw_fn = val_part
        elif key_name == 'N':
            raw_n = val_part
        elif ('EMAIL' in key_name) and not current_card['email']:
            current_card['email'] = val_part
        elif ('TEL' in key_name) and not current_card['phone']:
            current_card['phone'] = val_part
        elif key_name == 'TITLE' and not current_card['job_title']:
            current_card['job_title'] = val_part
        elif key_name == 'ORG' and not current_card['company_name']:
            current_card['company_name'] = val_part.split(';')[0].strip()
        elif key_name == 'ADR' and not current_card['address']:
            adr_parts = [p.strip() for p in val_part.split(';') if p.strip()]
            current_card['address'] = ', '.join(adr_parts)

    return cards


@contacts_router.post("/import", response={201: dict})
@contacts_router.post("/import/", response={201: dict})
def import_contacts(request, data: BulkContactImportSchema):
    org = request.user.organization
    created_count = 0
    skipped_count = 0
    errors = []

    default_assigned_to = None
    if data.assigned_to_id:
        default_assigned_to = User.objects.filter(id=data.assigned_to_id, organization=org).first()

    default_status = data.status or 'LEAD'

    with transaction.atomic():
        for idx, item in enumerate(data.contacts):
            try:
                first_name = (item.first_name or '').strip()
                last_name = (item.last_name or '').strip() or '.'
                email = (item.email or '').strip()
                phone = (item.phone or '').strip()

                if not first_name:
                    first_name = "Contact"

                if not data.bypass_duplicates:
                    dup_query = Q(first_name__iexact=first_name, last_name__iexact=last_name)
                    if email:
                        dup_query |= Q(email__iexact=email)
                    if phone:
                        dup_query |= Q(phone=phone)

                    if Contact.objects.filter(dup_query, organization=org).exists():
                        skipped_count += 1
                        continue

                company = None
                if item.company_name:
                    company, _ = Company.objects.get_or_create(
                        name=item.company_name.strip(),
                        organization=org
                    )

                assigned_to = default_assigned_to
                if item.assigned_to_id:
                    u = User.objects.filter(id=item.assigned_to_id, organization=org).first()
                    if u:
                        assigned_to = u

                Contact.objects.create(
                    organization=org,
                    first_name=first_name,
                    last_name=last_name,
                    email=email,
                    phone=phone,
                    job_title=item.job_title or None,
                    address=item.address or None,
                    status=item.status or default_status,
                    company=company,
                    assigned_to=assigned_to
                )
                created_count += 1
            except Exception as e:
                errors.append(f"Contact {idx + 1}: {str(e)}")

    return 201, {
        "success": True,
        "created_count": created_count,
        "skipped_count": skipped_count,
        "errors": errors
    }


@contacts_router.post("/import-vcf", response={201: dict})
@contacts_router.post("/import-vcf/", response={201: dict})
def import_vcf_file(
    request,
    file: UploadedFile = File(...),
    status: Optional[str] = 'LEAD',
    assigned_to_id: Optional[UUID] = None,
    bypass_duplicates: Optional[bool] = True
):
    try:
        content = file.read().decode('utf-8', errors='ignore')
    except Exception as e:
        raise HttpError(400, f"Unable to read VCF file: {str(e)}")

    parsed_cards = parse_vcf_content(content)
    if not parsed_cards:
        raise HttpError(400, "No valid vCard contacts found in the uploaded VCF file.")

    import_schema = BulkContactImportSchema(
        contacts=[
            BulkContactImportItem(
                first_name=c['first_name'],
                last_name=c['last_name'],
                email=c['email'],
                phone=c['phone'],
                job_title=c['job_title'],
                address=c['address'],
                company_name=c['company_name'],
                status=status,
                assigned_to_id=assigned_to_id
            )
            for c in parsed_cards
        ],
        status=status,
        assigned_to_id=assigned_to_id,
        bypass_duplicates=bypass_duplicates
    )

    return import_contacts(request, import_schema)

@contacts_router.put("/{id}", response=ContactSchema)
@contacts_router.put("/{id}/", response=ContactSchema)
def update_contact(request, id: UUID, data: ContactCreateSchema):
    contact = Contact.objects.filter(id=id, organization=request.user.organization).first()
    if not contact:
        raise HttpError(404, "Contact not found.")
        
    # Role checking: Sales Reps can only edit contacts assigned to them (or unassigned contacts)
    if request.user.role == User.SALES_REP:
        if contact.assigned_to and contact.assigned_to_id != request.user.id:
            raise HttpError(403, "Permission Denied: You can only edit contacts assigned to you.")

    payload = data.dict()
    company_id = payload.pop('company_id', None)
    assigned_to_id = payload.pop('assigned_to_id', None)
    custom_fields = payload.pop('custom_fields', None)

    if company_id:
        company = Company.objects.filter(id=company_id, organization=request.user.organization).first()
        if not company:
            raise HttpError(400, "Invalid Company ID.")
        contact.company = company
    else:
        contact.company = None

    if assigned_to_id:
        assigned_to = User.objects.filter(id=assigned_to_id, organization=request.user.organization).first()
        if not assigned_to:
            raise HttpError(400, "Invalid Assigned User ID.")
        contact.assigned_to = assigned_to
    else:
        contact.assigned_to = None

    if custom_fields is not None:
        contact.custom_fields = custom_fields
    elif contact.custom_fields is None:
        contact.custom_fields = {}

    for attr, val in payload.items():
        setattr(contact, attr, val)
    contact.save()
    return contact

@contacts_router.delete("/{id}", response={204: None})
@contacts_router.delete("/{id}/", response={204: None})
def delete_contact(request, id: UUID):
    contact = Contact.objects.filter(id=id, organization=request.user.organization).first()
    if not contact:
        raise HttpError(404, "Contact not found.")
        
    if request.user.role == User.SALES_REP:
        if contact.assigned_to and contact.assigned_to_id != request.user.id:
            raise HttpError(403, "Permission Denied: You can only delete contacts assigned to you.")
            
    contact.delete()
    return 204, None

@contacts_router.post("/{id}/merge", response=ContactSchema)
@contacts_router.post("/{id}/merge/", response=ContactSchema)
def merge_contact(request, id: UUID, candidate_id: UUID):
    primary = Contact.objects.filter(id=id, organization=request.user.organization).first()
    if not primary:
        raise HttpError(404, "Primary contact not found.")
    duplicate = Contact.objects.filter(id=candidate_id, organization=request.user.organization).first()
    if not duplicate:
        raise HttpError(404, "Duplicate contact not found.")
    if primary.id == duplicate.id:
        raise HttpError(400, "Cannot merge a contact into itself.")

    with transaction.atomic():
        # Merge basic fields if primary's field is empty
        for field in ['phone', 'job_title', 'notes', 'source', 'lifecycle_status']:
            if not getattr(primary, field) and getattr(duplicate, field):
                setattr(primary, field, getattr(duplicate, field))
        
        # Merge custom fields dict
        p_cf = primary.custom_fields or {}
        d_cf = duplicate.custom_fields or {}
        for k, v in d_cf.items():
            if k not in p_cf or not p_cf[k]:
                p_cf[k] = v
        primary.custom_fields = p_cf
        primary.save()

        # Update dependent associations
        Deal.objects.filter(contact=duplicate, organization=request.user.organization).update(contact=primary)
        Activity.objects.filter(contact=duplicate, organization=request.user.organization).update(contact=primary)
        Task.objects.filter(contact=duplicate, organization=request.user.organization).update(contact=primary)

        # Merge CustomerList memberships
        for cust_list in duplicate.customer_lists.all():
            cust_list.contacts.add(primary)
            cust_list.contacts.remove(duplicate)

        # Delete duplicate contact
        duplicate.delete()

    primary = Contact.objects.filter(id=id, organization=request.user.organization).select_related('company', 'assigned_to').first()
    return primary

@contacts_router.post("/{id}/extend", response=ContactSchema)
@contacts_router.post("/{id}/extend/", response=ContactSchema)
def extend_lead_lifecycle(request, id: UUID, days: int):
    contact = Contact.objects.filter(id=id, organization=request.user.organization).first()
    if not contact:
        raise HttpError(404, "Contact not found.")
    contact.lifecycle_extension_days += days
    contact.lifecycle_status = 'ACTIVE'
    contact.is_active_lead = True
    contact.save()
    return contact


# ----------------- DEALS API -----------------

@deals_router.get("", response=List[DealSchema])
@deals_router.get("/", response=List[DealSchema])
@paginate(LimitOffsetPagination)
def list_deals(
    request, 
    search: Optional[str] = None, 
    stage_id: Optional[UUID] = None,
    contact_id: Optional[UUID] = None,
    company_id: Optional[UUID] = None,
    status: Optional[str] = None,
    ordering: str = '-created_at'
):
    qs = Deal.objects.filter(organization=request.user.organization).select_related('stage', 'contact', 'company')
    
    if search:
        qs = qs.filter(title__icontains=search)
    if stage_id:
        qs = qs.filter(stage_id=stage_id)
    if contact_id:
        qs = qs.filter(contact_id=contact_id)
    if company_id:
        qs = qs.filter(company_id=company_id)
    if status:
        qs = qs.filter(status=status)
        
    allowed_orderings = ['title', '-title', 'value', '-value', 'expected_close_date', '-expected_close_date', 'created_at', '-created_at']
    if ordering in allowed_orderings:
        qs = qs.order_by(ordering)
    return qs

@deals_router.get("/{id}", response=DealSchema)
@deals_router.get("/{id}/", response=DealSchema)
def get_deal(request, id: UUID):
    deal = Deal.objects.filter(id=id, organization=request.user.organization).select_related('stage', 'contact', 'company').first()
    if not deal:
        raise HttpError(404, "Deal not found.")
    return deal

@deals_router.post("", response={201: DealSchema})
@deals_router.post("/", response={201: DealSchema})
def create_deal(request, data: DealCreateSchema):
    payload = data.dict()
    stage_id = payload.pop('stage_id')
    contact_id = payload.pop('contact_id', None)
    company_id = payload.pop('company_id', None)
    
    # Verify relations belong to organization
    stage = Stage.objects.filter(id=stage_id, organization=request.user.organization).first()
    if not stage:
        raise HttpError(400, "Invalid Stage ID.")
        
    contact = None
    if contact_id:
        contact = Contact.objects.filter(id=contact_id, organization=request.user.organization).first()
        if not contact:
            raise HttpError(400, "Invalid Contact ID.")
            
    company = None
    if company_id:
        company = Company.objects.filter(id=company_id, organization=request.user.organization).first()
        if not company:
            raise HttpError(400, "Invalid Company ID.")

    deal = Deal.objects.create(
        organization=request.user.organization,
        stage=stage,
        contact=contact,
        company=company,
        **payload
    )
    return 201, deal

@deals_router.put("/{id}", response=DealSchema)
@deals_router.put("/{id}/", response=DealSchema)
def update_deal(request, id: UUID, data: DealCreateSchema):
    deal = Deal.objects.filter(id=id, organization=request.user.organization).first()
    if not deal:
        raise HttpError(404, "Deal not found.")
        
    # Role checking: Sales Reps can only edit deals if they are the assignee of the associated contact
    if request.user.role == User.SALES_REP:
        if deal.contact and deal.contact.assigned_to and deal.contact.assigned_to_id != request.user.id:
            raise HttpError(403, "Permission Denied: You can only edit deals associated with contacts assigned to you.")

    payload = data.dict()
    stage_id = payload.pop('stage_id')
    contact_id = payload.pop('contact_id', None)
    company_id = payload.pop('company_id', None)

    stage = Stage.objects.filter(id=stage_id, organization=request.user.organization).first()
    if not stage:
        raise HttpError(400, "Invalid Stage ID.")
    deal.stage = stage

    if contact_id:
        contact = Contact.objects.filter(id=contact_id, organization=request.user.organization).first()
        if not contact:
            raise HttpError(400, "Invalid Contact ID.")
        deal.contact = contact
    else:
        deal.contact = None

    if company_id:
        company = Company.objects.filter(id=company_id, organization=request.user.organization).first()
        if not company:
            raise HttpError(400, "Invalid Company ID.")
        deal.company = company
    else:
        deal.company = None

    for attr, val in payload.items():
        setattr(deal, attr, val)
    deal.save()
    return deal

@deals_router.delete("/{id}", response={204: None})
@deals_router.delete("/{id}/", response={204: None})
def delete_deal(request, id: UUID):
    deal = Deal.objects.filter(id=id, organization=request.user.organization).first()
    if not deal:
        raise HttpError(404, "Deal not found.")
        
    if request.user.role == User.SALES_REP:
        if deal.contact and deal.contact.assigned_to and deal.contact.assigned_to_id != request.user.id:
            raise HttpError(403, "Permission Denied: You can only delete deals associated with contacts assigned to you.")
            
    deal.delete()
    return 204, None


# Projects API Endpoints
@projects_router.get("", response=List[ProjectSchema])
@projects_router.get("/", response=List[ProjectSchema])
@paginate(LimitOffsetPagination)
def list_projects(request, search: Optional[str] = None, contact_id: Optional[UUID] = None, deal_id: Optional[UUID] = None):
    qs = Project.objects.filter(organization=request.user.organization).select_related('manager', 'deal').prefetch_related('members')
    if search:
        qs = qs.filter(name__icontains=search)
    if contact_id:
        qs = qs.filter(deal__contact_id=contact_id)
    if deal_id:
        qs = qs.filter(deal_id=deal_id)
    return qs

@projects_router.get("/{id}", response=ProjectSchema)
@projects_router.get("/{id}/", response=ProjectSchema)
def get_project(request, id: UUID):
    project = Project.objects.filter(id=id, organization=request.user.organization).select_related('manager', 'deal').prefetch_related('members').first()
    if not project:
        raise HttpError(404, "Project not found.")
    return project

@projects_router.post("", response={201: ProjectSchema})
@projects_router.post("/", response={201: ProjectSchema})
def create_project(request, data: ProjectCreateSchema):
    payload = data.dict()
    manager_id = payload.pop('manager_id', None)
    deal_id = payload.pop('deal_id', None)
    members_ids = payload.pop('members_ids', None) or []
    
    # Ensure attachments list is not Null
    if payload.get('attachments') is None:
        payload['attachments'] = []
        
    manager = None
    if manager_id:
        manager = User.objects.filter(id=manager_id, organization=request.user.organization).first()
        if not manager:
            raise HttpError(400, "Invalid manager ID.")
            
    deal = None
    if deal_id:
        deal = Deal.objects.filter(id=deal_id, organization=request.user.organization).first()
        if not deal:
            raise HttpError(400, "Invalid deal ID.")
            
    project = Project.objects.create(
        organization=request.user.organization,
        manager=manager,
        deal=deal,
        **payload
    )
    if members_ids:
        members = User.objects.filter(id__in=members_ids, organization=request.user.organization)
        project.members.set(members)
    return 201, project

@projects_router.put("/{id}", response=ProjectSchema)
@projects_router.put("/{id}/", response=ProjectSchema)
def update_project(request, id: UUID, data: ProjectCreateSchema):
    project = Project.objects.filter(id=id, organization=request.user.organization).first()
    if not project:
        raise HttpError(404, "Project not found.")
        
    # Use exclude_unset=True to avoid overwriting omitted fields like attachments
    payload = data.dict(exclude_unset=True)
    
    if 'manager_id' in payload:
        manager_id = payload.pop('manager_id')
        if manager_id:
            manager = User.objects.filter(id=manager_id, organization=request.user.organization).first()
            project.manager = manager
        else:
            project.manager = None
            
    if 'deal_id' in payload:
        deal_id = payload.pop('deal_id')
        if deal_id:
            deal = Deal.objects.filter(id=deal_id, organization=request.user.organization).first()
            project.deal = deal
        else:
            project.deal = None
            
    if 'members_ids' in payload:
        members_ids = payload.pop('members_ids')
        if members_ids is not None:
            members = User.objects.filter(id__in=members_ids, organization=request.user.organization)
            project.members.set(members)
            
    if 'attachments' in payload and payload['attachments'] is None:
        payload['attachments'] = []
        
    for k, v in payload.items():
        setattr(project, k, v)
    project.save()
    return project

@projects_router.delete("/{id}", response={204: None})
@projects_router.delete("/{id}/", response={204: None})
def delete_project(request, id: UUID):
    project = Project.objects.filter(id=id, organization=request.user.organization).first()
    if not project:
        raise HttpError(404, "Project not found.")
    project.delete()
    return 204, None


# ----------------- SETTINGS / LIFECYCLE API -----------------

@settings_router.get("/lifecycle", response=OrganizationLifecycleSettingsSchema)
@settings_router.get("/lifecycle/", response=OrganizationLifecycleSettingsSchema)
def get_lifecycle_settings(request):
    if request.user.role == 'SALES_REP':
        raise HttpError(403, "Access restricted. Sales Representatives do not have access to Organization Settings.")
    org = request.user.organization
    return {
        "lead_lifecycle_timer_enabled": org.lead_lifecycle_timer_enabled,
        "default_lead_lifecycle_days": org.default_lead_lifecycle_days
    }

@settings_router.put("/lifecycle", response=OrganizationLifecycleSettingsSchema)
@settings_router.put("/lifecycle/", response=OrganizationLifecycleSettingsSchema)
def update_lifecycle_settings(request, data: OrganizationLifecycleSettingsSchema):
    if request.user.role == 'SALES_REP':
        raise HttpError(403, "Access restricted. Sales Representatives do not have access to Organization Settings.")
    org = request.user.organization
    org.lead_lifecycle_timer_enabled = data.lead_lifecycle_timer_enabled
    org.default_lead_lifecycle_days = data.default_lead_lifecycle_days
    org.save()
    return {
        "lead_lifecycle_timer_enabled": org.lead_lifecycle_timer_enabled,
        "default_lead_lifecycle_days": org.default_lead_lifecycle_days
    }

@settings_router.get("/lifecycle-rules", response=List[LeadLifecycleRuleSchema])
@settings_router.get("/lifecycle-rules/", response=List[LeadLifecycleRuleSchema])
def list_lifecycle_rules(request):
    if request.user.role == 'SALES_REP':
        raise HttpError(403, "Access restricted. Sales Representatives do not have access to Organization Settings.")
    return LeadLifecycleRule.objects.filter(organization=request.user.organization)

@settings_router.post("/lifecycle-rules", response={201: LeadLifecycleRuleSchema})
@settings_router.post("/lifecycle-rules/", response={201: LeadLifecycleRuleSchema})
def create_lifecycle_rule(request, data: LeadLifecycleRuleCreateSchema):
    if request.user.role == 'SALES_REP':
        raise HttpError(403, "Access restricted. Sales Representatives do not have access to Organization Settings.")
    rule = LeadLifecycleRule.objects.create(
        organization=request.user.organization,
        **data.dict()
    )
    return 201, rule

@settings_router.put("/lifecycle-rules/{id}", response=LeadLifecycleRuleSchema)
@settings_router.put("/lifecycle-rules/{id}/", response=LeadLifecycleRuleSchema)
def update_lifecycle_rule(request, id: UUID, data: LeadLifecycleRuleCreateSchema):
    if request.user.role == 'SALES_REP':
        raise HttpError(403, "Access restricted. Sales Representatives do not have access to Organization Settings.")
    rule = LeadLifecycleRule.objects.filter(id=id, organization=request.user.organization).first()
    if not rule:
        raise HttpError(404, "Rule not found.")
    for k, v in data.dict().items():
        setattr(rule, k, v)
    rule.save()
    return rule

@settings_router.delete("/lifecycle-rules/{id}", response={204: None})
def delete_lifecycle_rule(request, id: UUID):
    if request.user.role == 'SALES_REP':
        raise HttpError(403, "Access restricted. Sales Representatives do not have access to Organization Settings.")
    rule = LeadLifecycleRule.objects.filter(id=id, organization=request.user.organization).first()
    if not rule:
        raise HttpError(404, "Rule not found.")
    rule.delete()
    return 204, None





# ----------------- CUSTOMER LISTS / SEGMENTS API -----------------

@customer_lists_router.get("", response=List[CustomerListSchema])
@customer_lists_router.get("/", response=List[CustomerListSchema])
def list_customer_lists(request):
    lists = CustomerList.objects.filter(organization=request.user.organization)
    res = []
    for l in lists:
        if l.list_type == CustomerList.STATIC:
            count = l.contacts.count()
        else:
            count = count_smart_list_contacts(request.user.organization, l.rules)
        res.append({
            "id": l.id,
            "name": l.name,
            "list_type": l.list_type,
            "rules": l.rules,
            "contacts_count": count
        })
    return res

@customer_lists_router.post("", response={201: CustomerListSchema})
@customer_lists_router.post("/", response={201: CustomerListSchema})
def create_customer_list(request, data: CustomerListCreateSchema):
    cl = CustomerList.objects.create(
        organization=request.user.organization,
        **data.dict()
    )
    return 201, {
        "id": cl.id,
        "name": cl.name,
        "list_type": cl.list_type,
        "rules": cl.rules,
        "contacts_count": 0
    }

@customer_lists_router.delete("/{id}", response={204: None})
@customer_lists_router.delete("/{id}/", response={204: None})
def delete_customer_list(request, id: UUID):
    cl = CustomerList.objects.filter(id=id, organization=request.user.organization).first()
    if not cl:
        raise HttpError(404, "Customer list not found.")
    cl.delete()
    return 204, None

def evaluate_smart_list_query(organization, rules):
    qs = Contact.objects.filter(organization=organization).select_related('company', 'assigned_to')
    if not rules:
        return qs
    
    # rule: purchased_product
    purchased_product = rules.get('purchased_product')
    if purchased_product:
        qs = qs.filter(deals__title__icontains=purchased_product, deals__status=Deal.WON)
        
    # rule: last_purchase_month
    last_purchase_month = rules.get('last_purchase_month')
    if last_purchase_month is not None:
        try:
            m = int(last_purchase_month)
            qs = qs.filter(deals__expected_close_date__month=m, deals__status=Deal.WON)
        except ValueError:
            pass
            
    # rule: inactive_days
    inactive_days = rules.get('inactive_days')
    if inactive_days is not None:
        try:
            days = int(inactive_days)
            cutoff = timezone.now() - timedelta(days=days)
            active_contacts = Contact.objects.filter(
                organization=organization,
                deals__status=Deal.WON,
                deals__updated_at__gte=cutoff
            ).values_list('id', flat=True)
            qs = qs.exclude(id__in=active_contacts)
        except ValueError:
            pass
            
    return qs.distinct()

def count_smart_list_contacts(organization, rules):
    return evaluate_smart_list_query(organization, rules).count()

@customer_lists_router.get("/{id}/contacts", response=List[ContactSchema])
@customer_lists_router.get("/{id}/contacts/", response=List[ContactSchema])
def get_customer_list_contacts(request, id: UUID):
    cl = CustomerList.objects.filter(id=id, organization=request.user.organization).first()
    if not cl:
        raise HttpError(404, "Customer list not found.")
    if cl.list_type == CustomerList.STATIC:
        return cl.contacts.all()
    else:
        return evaluate_smart_list_query(request.user.organization, cl.rules)

@customer_lists_router.post("/{id}/add-contact", response={200: bool})
@customer_lists_router.post("/{id}/add-contact/", response={200: bool})
def add_contact_to_static_list(request, id: UUID, contact_id: UUID):
    cl = CustomerList.objects.filter(id=id, organization=request.user.organization, list_type=CustomerList.STATIC).first()
    if not cl:
        raise HttpError(404, "Static customer list not found.")
    contact = Contact.objects.filter(id=contact_id, organization=request.user.organization).first()
    if not contact:
        raise HttpError(404, "Contact not found.")
    cl.contacts.add(contact)
    return True

@customer_lists_router.post("/{id}/remove-contact", response={200: bool})
@customer_lists_router.post("/{id}/remove-contact/", response={200: bool})
def remove_contact_from_static_list(request, id: UUID, contact_id: UUID):
    cl = CustomerList.objects.filter(id=id, organization=request.user.organization, list_type=CustomerList.STATIC).first()
    if not cl:
        raise HttpError(404, "Static customer list not found.")
    contact = Contact.objects.filter(id=contact_id, organization=request.user.organization).first()
    if not contact:
        raise HttpError(404, "Contact not found.")
    cl.contacts.remove(contact)
    return True


# ----------------- CUSTOM MODULES API -----------------

@custom_modules_router.get("", response=List[CustomModuleSchema])
@custom_modules_router.get("/", response=List[CustomModuleSchema])
def list_custom_modules(request):
    return CustomModule.objects.filter(organization=request.user.organization)

@custom_modules_router.post("", response={201: CustomModuleSchema})
@custom_modules_router.post("/", response={201: CustomModuleSchema})
def create_custom_module(request, data: CustomModuleCreateSchema):
    if request.user.role == 'SALES_REP':
        raise HttpError(403, "Access restricted. Sales Representatives do not have permission to create custom modules.")
    try:
        cm = CustomModule.objects.create(
            organization=request.user.organization,
            **data.dict()
        )
        return 201, cm
    except Exception as e:
        raise HttpError(400, f"Error creating custom module: {str(e)}")

@custom_modules_router.get("/{id}", response=CustomModuleSchema)
@custom_modules_router.get("/{id}/", response=CustomModuleSchema)
def get_custom_module(request, id: UUID):
    cm = CustomModule.objects.filter(id=id, organization=request.user.organization).first()
    if not cm:
        raise HttpError(404, "Custom module not found.")
    return cm

@custom_modules_router.delete("/{id}", response={204: None})
@custom_modules_router.delete("/{id}/", response={204: None})
def delete_custom_module(request, id: UUID):
    if request.user.role == 'SALES_REP':
        raise HttpError(403, "Access restricted. Sales Representatives do not have permission to delete custom modules.")
    cm = CustomModule.objects.filter(id=id, organization=request.user.organization).first()
    if not cm:
        raise HttpError(404, "Custom module not found.")
    cm.delete()
    return 204, None

@custom_modules_router.get("/{id}/records", response=List[CustomModuleRecordSchema])
@custom_modules_router.get("/{id}/records/", response=List[CustomModuleRecordSchema])
def list_custom_records(request, id: UUID):
    cm = CustomModule.objects.filter(id=id, organization=request.user.organization).first()
    if not cm:
        raise HttpError(404, "Custom module not found.")
    return CustomModuleRecord.objects.filter(custom_module=cm, organization=request.user.organization).order_by('-created_at')

@custom_modules_router.post("/{id}/records", response={201: CustomModuleRecordSchema})
@custom_modules_router.post("/{id}/records/", response={201: CustomModuleRecordSchema})
def create_custom_record(request, id: UUID, data: dict):
    cm = CustomModule.objects.filter(id=id, organization=request.user.organization).first()
    if not cm:
        raise HttpError(404, "Custom module not found.")
    
    # Optional field validation
    for field in cm.fields:
        fname = field.get('name')
        freq = field.get('required')
        if fname and freq and fname not in data:
            raise HttpError(400, f"Field '{fname}' is required.")
            
    rec = CustomModuleRecord.objects.create(
        custom_module=cm,
        organization=request.user.organization,
        data=data
    )
    return 201, rec

@custom_modules_router.put("/{id}/records/{record_id}", response=CustomModuleRecordSchema)
@custom_modules_router.put("/{id}/records/{record_id}/", response=CustomModuleRecordSchema)
def update_custom_record(request, id: UUID, record_id: UUID, data: dict):
    cm = CustomModule.objects.filter(id=id, organization=request.user.organization).first()
    if not cm:
        raise HttpError(404, "Custom module not found.")
    rec = CustomModuleRecord.objects.filter(id=record_id, custom_module=cm, organization=request.user.organization).first()
    if not rec:
        raise HttpError(404, "Record not found.")
        
    for field in cm.fields:
        fname = field.get('name')
        freq = field.get('required')
        if fname and freq and fname not in data:
            raise HttpError(400, f"Field '{fname}' is required.")
            
    rec.data = data
    rec.save()
    return rec

@custom_modules_router.delete("/{id}/records/{record_id}", response={204: None})
@custom_modules_router.delete("/{id}/records/{record_id}/", response={204: None})
def delete_custom_record(request, id: UUID, record_id: UUID):
    cm = CustomModule.objects.filter(id=id, organization=request.user.organization).first()
    if not cm:
        raise HttpError(404, "Custom module not found.")
    rec = CustomModuleRecord.objects.filter(id=record_id, custom_module=cm, organization=request.user.organization).first()
    if not rec:
        raise HttpError(404, "Record not found.")
    rec.delete()
    return 204, None


# ----------------- PIPELINES API -----------------
@pipelines_router.get("", response=List[PipelineSchema])
@pipelines_router.get("/", response=List[PipelineSchema])
def list_pipelines(request):
    return Pipeline.objects.filter(organization=request.user.organization)

@pipelines_router.get("/{id}", response=PipelineSchema)
@pipelines_router.get("/{id}/", response=PipelineSchema)
def get_pipeline(request, id: UUID):
    p = Pipeline.objects.filter(id=id, organization=request.user.organization).first()
    if not p:
        raise HttpError(404, "Pipeline not found.")
    return p

@pipelines_router.post("", response={201: PipelineSchema})
@pipelines_router.post("/", response={201: PipelineSchema})
def create_pipeline(request, data: PipelineCreateSchema):
    p = Pipeline.objects.create(
        organization=request.user.organization,
        **data.dict()
    )
    return 201, p

@pipelines_router.put("/{id}", response=PipelineSchema)
@pipelines_router.put("/{id}/", response=PipelineSchema)
def update_pipeline(request, id: UUID, data: PipelineCreateSchema):
    p = Pipeline.objects.filter(id=id, organization=request.user.organization).first()
    if not p:
        raise HttpError(404, "Pipeline not found.")
    for k, v in data.dict().items():
        setattr(p, k, v)
    p.save()
    return p

@pipelines_router.delete("/{id}", response={204: None})
@pipelines_router.delete("/{id}/", response={204: None})
def delete_pipeline(request, id: UUID):
    p = Pipeline.objects.filter(id=id, organization=request.user.organization).first()
    if not p:
        raise HttpError(404, "Pipeline not found.")
    p.delete()
    return 204, None


# ----------------- CUSTOM FIELD DEFINITIONS API -----------------
@settings_router.get("/custom-fields", response=List[CustomFieldDefinitionSchema])
@settings_router.get("/custom-fields/", response=List[CustomFieldDefinitionSchema])
def list_custom_fields(request, model_name: Optional[str] = None):
    qs = CustomFieldDefinition.objects.filter(organization=request.user.organization)
    if model_name:
        qs = qs.filter(model_name=model_name.upper())
    return qs

@settings_router.post("/custom-fields", response={201: CustomFieldDefinitionSchema})
@settings_router.post("/custom-fields/", response={201: CustomFieldDefinitionSchema})
def create_custom_field(request, data: CustomFieldDefinitionCreateSchema):
    payload = data.dict()
    payload['model_name'] = payload['model_name'].upper()
    cf = CustomFieldDefinition.objects.create(
        organization=request.user.organization,
        **payload
    )
    return 201, cf

@settings_router.delete("/custom-fields/{id}", response={204: None})
@settings_router.delete("/custom-fields/{id}/", response={204: None})
def delete_custom_field(request, id: UUID):
    cf = CustomFieldDefinition.objects.filter(id=id, organization=request.user.organization).first()
    if not cf:
        raise HttpError(404, "Custom field definition not found.")
    cf.delete()
    return 204, None


# ----------------- REPORTS API -----------------
@reports_router.get("", response=List[ReportSchema])
@reports_router.get("/", response=List[ReportSchema])
def list_reports(request):
    return Report.objects.filter(organization=request.user.organization)

@reports_router.post("", response={201: ReportSchema})
@reports_router.post("/", response={201: ReportSchema})
def create_report(request, data: ReportCreateSchema):
    r = Report.objects.create(
        organization=request.user.organization,
        created_by=request.user,
        **data.dict()
    )
    return 201, r

@reports_router.delete("/{id}", response={204: None})
@reports_router.delete("/{id}/", response={204: None})
def delete_report(request, id: UUID):
    r = Report.objects.filter(id=id, organization=request.user.organization).first()
    if not r:
        raise HttpError(404, "Report not found.")
    r.delete()
    return 204, None

@reports_router.get("/{id}/data")
@reports_router.get("/{id}/data/")
def evaluate_report_data(request, id: UUID):
    r = Report.objects.filter(id=id, organization=request.user.organization).first()
    if not r:
        raise HttpError(404, "Report not found.")
        
    org = request.user.organization
    module = r.base_module.upper()
    filters = r.filters or {}
    
    rows = []
    summary = {}
    
    if module == 'EMPLOYEES':
        qs = User.objects.filter(organization=org)
        for u in qs:
            rows.append({
                "id": str(u.id),
                "name": f"{u.first_name} {u.last_name}",
                "email": u.email,
                "role": u.role,
                "created_at": u.date_joined.isoformat() if u.date_joined else ""
            })
        summary = {"total_employees": qs.count()}
    elif module == 'TASKS':
        qs = Task.objects.filter(organization=org)
        if filters.get('status'):
            qs = qs.filter(status=filters['status'])
        for t in qs:
            rows.append({
                "id": str(t.id),
                "title": t.title,
                "status": t.status,
                "priority": t.priority,
                "due_date": t.due_date.isoformat() if t.due_date else ""
            })
        summary = {
            "total_tasks": qs.count(),
            "todo": qs.filter(status='TODO').count(),
            "in_progress": qs.filter(status='IN_PROGRESS').count(),
            "done": qs.filter(status='DONE').count(),
        }
    elif module in ['LEADS', 'CUSTOMERS']:
        qs = Contact.objects.filter(organization=org)
        if module == 'LEADS':
            qs = qs.filter(status='LEAD')
        else:
            qs = qs.filter(status='CUSTOMER')
        for c in qs:
            rows.append({
                "id": str(c.id),
                "name": f"{c.first_name} {c.last_name}",
                "email": c.email,
                "phone": c.phone,
                "created_at": c.created_at.isoformat()
            })
        summary = {"total_count": qs.count()}
    elif module == 'DEALS':
        qs = Deal.objects.filter(organization=org)
        if filters.get('status'):
            qs = qs.filter(status=filters['status'])
        total_value = 0
        for d in qs:
            total_value += float(d.value)
            rows.append({
                "id": str(d.id),
                "title": d.title,
                "value": float(d.value),
                "status": d.status,
                "probability": d.probability
            })
        summary = {
            "total_deals": qs.count(),
            "total_value": total_value,
            "won": qs.filter(status='WON').count(),
            "open": qs.filter(status='OPEN').count(),
            "lost": qs.filter(status='LOST').count(),
        }
    elif module == 'PROJECTS':
        qs = Project.objects.filter(organization=org)
        if filters.get('status'):
            qs = qs.filter(status=filters['status'])
        for p in qs:
            rows.append({
                "id": str(p.id),
                "name": p.name,
                "status": p.status,
                "progress": p.progress
            })
        summary = {
            "total_projects": qs.count(),
            "planning": qs.filter(status='PLANNING').count(),
            "in_progress": qs.filter(status='IN_PROGRESS').count(),
            "ready": qs.filter(status='READY').count(),
            "delivered": qs.filter(status='DELIVERED').count(),
        }
    elif module == 'ACTIVITIES':
        qs = Activity.objects.filter(organization=org)
        for act in qs:
            rows.append({
                "id": str(act.id),
                "type": act.type,
                "content": act.content,
                "date": act.activity_date.isoformat()
            })
        summary = {"total_activities": qs.count()}
    else:
        summary = {"status": "Empty or unrecognized module"}
        
    return {"rows": rows, "summary": summary, "display_type": r.display_type}


# ----------------- EMAILS INTEGRATION API -----------------
@emails_router.get("/accounts", response=List[EmailAccountSchema])
def list_email_accounts(request):
    return EmailAccount.objects.filter(organization=request.user.organization, user=request.user)

@emails_router.post("/accounts", response={201: EmailAccountSchema})
def connect_email_account(request, data: EmailAccountCreateSchema):
    acc, created = EmailAccount.objects.update_or_create(
        organization=request.user.organization,
        user=request.user,
        email_address=data.email_address,
        defaults={"provider": data.provider, "is_connected": True}
    )
    return 201, acc

@emails_router.delete("/accounts/{id}", response={204: None})
def disconnect_email_account(request, id: UUID):
    acc = EmailAccount.objects.filter(id=id, organization=request.user.organization, user=request.user).first()
    if not acc:
        raise HttpError(404, "Email account not found.")
    acc.delete()
    return 204, None

@emails_router.post("/simulate-receive")
def simulate_receive_email(request, sender: str, recipient: str, subject: str, body: str):
    org = request.user.organization
    contact = Contact.objects.filter(organization=org, email=sender).first()
    if contact:
        Activity.objects.create(
            organization=org,
            performed_by=request.user,
            type=Activity.EMAIL,
            content=f"Received Email\nSubject: {subject}\n\n{body}",
            activity_date=timezone.now(),
            contact=contact,
            company=contact.company
        )
        return {"status": "success", "linked_contact": f"{contact.first_name} {contact.last_name}"}
    return {"status": "success", "linked_contact": None, "message": "Logged, but no contact found with email"}


# ----------------- WHATSAPP API -----------------
@whatsapp_router.get("/accounts", response=List[WhatsAppAccountSchema])
def list_whatsapp_accounts(request):
    return WhatsAppAccount.objects.filter(organization=request.user.organization)

@whatsapp_router.post("/accounts", response={201: WhatsAppAccountSchema})
def connect_whatsapp_account(request, data: WhatsAppAccountCreateSchema):
    acc = WhatsAppAccount.objects.create(
        organization=request.user.organization,
        phone_number=data.phone_number,
        display_name=data.display_name,
        is_connected=True
    )
    return 201, acc

@whatsapp_router.get("/conversations", response=List[WhatsAppConversationSchema])
def list_whatsapp_conversations(request):
    return WhatsAppConversation.objects.filter(whatsapp_account__organization=request.user.organization).select_related('contact', 'assigned_to', 'whatsapp_account')

@whatsapp_router.get("/conversations/{id}/messages", response=List[WhatsAppMessageSchema])
def get_whatsapp_messages(request, id: UUID):
    conv = WhatsAppConversation.objects.filter(id=id, whatsapp_account__organization=request.user.organization).first()
    if not conv:
        raise HttpError(404, "Conversation not found.")
    return WhatsAppMessage.objects.filter(conversation=conv).order_by('created_at')

@whatsapp_router.post("/conversations/{id}/messages", response={201: WhatsAppMessageSchema})
def send_whatsapp_message(request, id: UUID, text: str):
    conv = WhatsAppConversation.objects.filter(id=id, whatsapp_account__organization=request.user.organization).first()
    if not conv:
        raise HttpError(404, "Conversation not found.")
        
    msg = WhatsAppMessage.objects.create(
        conversation=conv,
        sender_type='AGENT',
        sender_name=f"{request.user.first_name} {request.user.last_name}",
        text=text
    )
    return 201, msg

@whatsapp_router.put("/conversations/{id}/assign")
def assign_whatsapp_conversation(request, id: UUID, user_id: Optional[UUID] = None):
    conv = WhatsAppConversation.objects.filter(id=id, whatsapp_account__organization=request.user.organization).first()
    if not conv:
        raise HttpError(404, "Conversation not found.")
        
    if user_id:
        u = User.objects.filter(id=user_id, organization=request.user.organization).first()
        conv.assigned_to = u
    else:
        conv.assigned_to = None
    conv.save()
    return {"status": "assigned"}

@whatsapp_router.post("/conversations/{id}/create-task")
def create_task_from_whatsapp(request, id: UUID, title: str, description: Optional[str] = None):
    conv = WhatsAppConversation.objects.filter(id=id, whatsapp_account__organization=request.user.organization).first()
    if not conv:
        raise HttpError(404, "Conversation not found.")
        
    t = Task.objects.create(
        organization=request.user.organization,
        assignee=request.user,
        title=title,
        description=description or f"WhatsApp follow up chat id: {conv.id}",
        contact=conv.contact,
        company=conv.contact.company if conv.contact else None,
        due_date=timezone.now() + timedelta(days=2)
    )
    return {"status": "success", "task_id": str(t.id)}

@whatsapp_router.post("/simulate-incoming-whatsapps")
def simulate_whatsapp(request, account_id: UUID, sender_phone: str, sender_name: str, message_text: str):
    account = WhatsAppAccount.objects.filter(id=account_id, organization=request.user.organization).first()
    if not account:
        raise HttpError(404, "WhatsApp account not found.")
        
    contact = Contact.objects.filter(organization=request.user.organization, phone=sender_phone).first()
    if not contact:
        contact = Contact.objects.create(
            organization=request.user.organization,
            first_name=sender_name,
            last_name="WhatsApp User",
            phone=sender_phone,
            email=f"{sender_phone}@whatsapp.simulated"
        )
        
    conv, _ = WhatsAppConversation.objects.get_or_create(
        whatsapp_account=account,
        contact=contact,
        defaults={"assigned_to": request.user}
    )
    
    msg = WhatsAppMessage.objects.create(
        conversation=conv,
        sender_type='CUSTOMER',
        sender_name=sender_name,
        text=message_text
    )
    
    return {"status": "success", "conversation_id": str(conv.id), "message_id": str(msg.id)}


# ----------------- AUTOMATIONS API -----------------
@automations_router.get("", response=List[AutomationRuleSchema])
def list_automations(request):
    return AutomationRule.objects.filter(organization=request.user.organization)

@automations_router.post("", response={201: AutomationRuleSchema})
def create_automation(request, data: AutomationRuleCreateSchema):
    rule = AutomationRule.objects.create(
        organization=request.user.organization,
        **data.dict()
    )
    return 201, rule

@automations_router.put("/{id}", response=AutomationRuleSchema)
def update_automation(request, id: UUID, data: AutomationRuleCreateSchema):
    rule = AutomationRule.objects.filter(id=id, organization=request.user.organization).first()
    if not rule:
        raise HttpError(404, "Rule not found.")
    for k, v in data.dict().items():
        setattr(rule, k, v)
    rule.save()
    return rule

@automations_router.delete("/{id}", response={204: None})
def delete_automation(request, id: UUID):
    rule = AutomationRule.objects.filter(id=id, organization=request.user.organization).first()
    if not rule:
        raise HttpError(404, "Rule not found.")
    rule.delete()
    return 204, None


# ----------------- NOTIFICATIONS API -----------------
@notifications_router.get("", response=List[NotificationSchema])
def list_notifications(request):
    return Notification.objects.filter(organization=request.user.organization, user=request.user).order_by('-created_at')

@notifications_router.post("/{id}/read")
def mark_notification_read(request, id: UUID):
    n = Notification.objects.filter(id=id, organization=request.user.organization, user=request.user).first()
    if not n:
        raise HttpError(404, "Notification not found.")
    n.is_read = True
    n.save()
    return {"status": "success"}

@notifications_router.post("/read-all")
def mark_all_notifications_read(request):
    Notification.objects.filter(organization=request.user.organization, user=request.user, is_read=False).update(is_read=True)
    return {"status": "success"}

@settings_router.get("/notifications-preference", response=NotificationPreferenceSchema)
def get_notification_preference(request):
    pref, _ = NotificationPreference.objects.get_or_create(user=request.user)
    return pref

@settings_router.put("/notifications-preference", response=NotificationPreferenceSchema)
def update_notification_preference(request, data: NotificationPreferenceSchema):
    pref, _ = NotificationPreference.objects.get_or_create(user=request.user)
    for k, v in data.dict().items():
        setattr(pref, k, v)
    pref.save()
    return pref


# ----------------- APPROVALS API -----------------
@approvals_router.get("/workflows", response=List[ApprovalWorkflowSchema])
def list_approval_workflows(request):
    return ApprovalWorkflow.objects.filter(organization=request.user.organization)

@approvals_router.post("/workflows", response={201: ApprovalWorkflowSchema})
def create_approval_workflow(request, data: ApprovalWorkflowCreateSchema):
    wf = ApprovalWorkflow.objects.create(
        organization=request.user.organization,
        **data.dict()
    )
    return 201, wf

@approvals_router.delete("/workflows/{id}", response={204: None})
def delete_approval_workflow(request, id: UUID):
    wf = ApprovalWorkflow.objects.filter(id=id, organization=request.user.organization).first()
    if not wf:
        raise HttpError(404, "Workflow not found.")
    wf.delete()
    return 204, None

@approvals_router.get("/requests", response=List[ApprovalRequestSchema])
def list_approval_requests(request):
    return ApprovalRequest.objects.filter(organization=request.user.organization)

@approvals_router.post("/requests", response={201: ApprovalRequestSchema})
def create_approval_request(request, data: ApprovalRequestCreateSchema):
    wf = ApprovalWorkflow.objects.filter(id=data.workflow_id, organization=request.user.organization).first()
    if not wf:
        raise HttpError(400, "Invalid approval workflow.")
        
    req = ApprovalRequest.objects.create(
        organization=request.user.organization,
        workflow=wf,
        title=data.title,
        description=data.description,
        requested_by=request.user,
        status='PENDING',
        current_step_index=0,
        history=[]
    )
    return 201, req

@approvals_router.post("/requests/{id}/action")
def update_approval_status(request, id: UUID, decision: str, comments: Optional[str] = None):
    req = ApprovalRequest.objects.filter(id=id, organization=request.user.organization).first()
    if not req:
        raise HttpError(404, "Approval request not found.")
        
    if decision not in ['APPROVED', 'REJECTED']:
        raise HttpError(400, "Invalid decision type.")
        
    steps = req.workflow.steps
    total_steps = len(steps)
    
    current_history = req.history or []
    current_history.append({
        "step": req.current_step_index,
        "user_id": str(request.user.id),
        "user_name": f"{request.user.first_name} {request.user.last_name}",
        "decision": decision,
        "comments": comments,
        "timestamp": timezone.now().isoformat()
    })
    req.history = current_history
    
    if decision == 'REJECTED':
        req.status = 'REJECTED'
    else: # APPROVED
        if req.current_step_index + 1 >= total_steps:
            req.status = 'APPROVED'
        else:
            req.current_step_index += 1
            
    req.save()
    return {"status": req.status, "current_step_index": req.current_step_index}


# ----------------- CALENDAR API -----------------
@calendar_router.get("/events")
def list_calendar_events(request, start_date: str, end_date: str, scope: str = 'COMPANY'):
    try:
        sd = datetime.fromisoformat(start_date.replace("Z", "+00:00"))
        ed = datetime.fromisoformat(end_date.replace("Z", "+00:00"))
    except Exception:
        sd = timezone.now() - timedelta(days=30)
        ed = timezone.now() + timedelta(days=30)
        
    events = []
    org = request.user.organization
    user = request.user

    # Enforce scope permissions
    if scope in ['COMPANY', 'TEAM'] and user.role not in [User.ADMIN, User.MANAGER]:
        raise HttpError(403, f"Access denied: role {user.role} does not have permissions for {scope} calendar view.")

    # Initialize querysets
    deals = Deal.objects.filter(organization=org, expected_close_date__range=[sd.date(), ed.date()])
    projects = Project.objects.filter(organization=org).filter(
        Q(start_date__isnull=False) & (
            Q(start_date__range=[sd.date(), ed.date()]) | Q(end_date__range=[sd.date(), ed.date()])
        )
    )
    tasks = Task.objects.filter(organization=org, due_date__range=[sd, ed])
    activities = Activity.objects.filter(organization=org, activity_date__range=[sd, ed])

    # Filter querysets based on scope
    if scope == 'PERSONAL':
        deals = deals.filter(contact__assigned_to=user)
        projects = projects.filter(Q(manager=user) | Q(members=user)).distinct()
        tasks = tasks.filter(assignee=user)
        activities = activities.filter(performed_by=user)
    elif scope == 'TEAM':
        if user.team:
            deals = deals.filter(Q(contact__assigned_to__team=user.team) | Q(contact__assigned_team=user.team)).distinct()
            projects = projects.filter(Q(manager__team=user.team) | Q(members__team=user.team)).distinct()
            tasks = tasks.filter(assignee__team=user.team)
            activities = activities.filter(performed_by__team=user.team)
        else:
            deals = deals.filter(contact__assigned_to=user)
            projects = projects.filter(Q(manager=user) | Q(members=user)).distinct()
            tasks = tasks.filter(assignee=user)
            activities = activities.filter(performed_by=user)

    # 1. Deals: expected_close_date
    for d in deals:
        events.append({
            "id": f"deal-{d.id}",
            "type": "DEAL",
            "title": f"Deal: {d.title} (Est. Close)",
            "start": d.expected_close_date.isoformat(),
            "end": d.expected_close_date.isoformat(),
            "color": "#6366f1",
            "details": f"Value: {d.value} {d.currency}"
        })
        
    # 2. Projects: start_date, end_date
    for p in projects:
        if p.start_date and sd.date() <= p.start_date <= ed.date():
            events.append({
                "id": f"project-start-{p.id}",
                "type": "PROJECT_START",
                "title": f"Project: {p.name} (Start)",
                "start": p.start_date.isoformat(),
                "end": p.start_date.isoformat(),
                "color": "#10b981",
                "details": f"Status: {p.status}"
            })
        if p.end_date and sd.date() <= p.end_date <= ed.date():
            events.append({
                "id": f"project-end-{p.id}",
                "type": "PROJECT_END",
                "title": f"Project: {p.name} (End)",
                "start": p.end_date.isoformat(),
                "end": p.end_date.isoformat(),
                "color": "#ef4444",
                "details": f"Progress: {p.progress}%"
            })
            
    # 3. Tasks: due_date
    for t in tasks:
        events.append({
            "id": f"task-{t.id}",
            "type": "TASK",
            "title": f"Task: {t.title}",
            "start": t.due_date.isoformat(),
            "end": t.due_date.isoformat(),
            "color": "#f59e0b",
            "details": f"Priority: {t.priority} | Status: {t.status}"
        })
        
    # 4. Activities: activity_date
    for act in activities:
        events.append({
            "id": f"activity-{act.id}",
            "type": "ACTIVITY",
            "title": f"Activity: {act.type}",
            "start": act.activity_date.isoformat(),
            "end": act.activity_date.isoformat(),
            "color": "#a855f7",
            "details": act.content[:100]
        })
        
    return events



# ----------------- DOCUMENTS API -----------------
@documents_router.get("", response=List[DocumentSchema])
def list_documents(
    request,
    contact_id: Optional[UUID] = None,
    company_id: Optional[UUID] = None,
    task_id: Optional[UUID] = None,
    project_id: Optional[UUID] = None,
    deal_id: Optional[UUID] = None,
    custom_record_id: Optional[UUID] = None
):
    qs = Document.objects.filter(organization=request.user.organization)
    if contact_id:
        qs = qs.filter(contact_id=contact_id)
    if company_id:
        qs = qs.filter(company_id=company_id)
    if task_id:
        qs = qs.filter(task_id=task_id)
    if project_id:
        qs = qs.filter(project_id=project_id)
    if deal_id:
        qs = qs.filter(deal_id=deal_id)
    if custom_record_id:
        qs = qs.filter(custom_record_id=custom_record_id)
    return qs


@documents_router.post("", response={201: DocumentSchema})
def create_document(request, data: DocumentCreateSchema):
    doc = Document.objects.create(
        organization=request.user.organization,
        uploaded_by=request.user,
        name=data.name,
        file_url=data.file_url,
        file_type=data.file_type,
        file_size=data.file_size,
        contact_id=data.contact_id,
        company_id=data.company_id,
        task_id=data.task_id,
        project_id=data.project_id,
        deal_id=data.deal_id,
        custom_record_id=data.custom_record_id
    )
    return 201, doc


@documents_router.delete("/{id}", response={204: None})
def delete_document(request, id: UUID):
    doc = Document.objects.filter(id=id, organization=request.user.organization).first()
    if not doc:
        raise HttpError(404, "Document not found")
    doc.delete()
    return 204, None


# ----------------- GLOBAL SEARCH API -----------------
@search_router.get("", response=dict)
@search_router.get("/", response=dict)
def global_search(request, q: str):
    org = request.user.organization
    if not q or len(q.strip()) < 1:
        return {
            "contacts": [], "tasks": [], "projects": [], "deals": [],
            "emails": [], "whatsapp": [], "documents": [], "activities": [],
            "shipments": [], "invoices": [], "receipts": []
        }
    
    q_str = q.strip()
    
    # 1. Contacts
    contacts = Contact.objects.filter(
        organization=org
    ).annotate(
        full_name=Concat('first_name', Value(' '), 'last_name', output_field=CharField()),
        rev_full_name=Concat('last_name', Value(' '), 'first_name', output_field=CharField()),
    ).filter(
        Q(first_name__icontains=q_str) |
        Q(last_name__icontains=q_str) |
        Q(full_name__icontains=q_str) |
        Q(rev_full_name__icontains=q_str) |
        Q(email__icontains=q_str) |
        Q(phone__icontains=q_str) |
        Q(whatsapp_number__icontains=q_str) |
        Q(company__name__icontains=q_str)
    )[:10]
    
    # 2. Tasks
    tasks = Task.objects.filter(
        organization=org
    ).filter(
        Q(title__icontains=q_str) |
        Q(description__icontains=q_str)
    )[:10]

    # 3. Projects
    projects = Project.objects.filter(
        organization=org
    ).filter(
        Q(name__icontains=q_str) |
        Q(description__icontains=q_str)
    )[:10]

    # 4. Deals
    deals = Deal.objects.filter(
        organization=org
    ).filter(
        Q(title__icontains=q_str)
    )[:10]

    # 5. Emails (Activities of type EMAIL containing q)
    emails = Activity.objects.filter(
        organization=org,
        type=Activity.EMAIL
    ).filter(
        Q(content__icontains=q_str)
    )[:10]

    # 6. WhatsApp Messages
    whatsapp = WhatsAppMessage.objects.filter(
        conversation__whatsapp_account__organization=org
    ).filter(
        Q(text__icontains=q_str) |
        Q(sender_name__icontains=q_str)
    ).select_related('conversation')[:10]

    # 7. Documents
    documents = Document.objects.filter(
        organization=org
    ).filter(
        Q(name__icontains=q_str) |
        Q(file_url__icontains=q_str)
    )[:10]

    # 8. Activities (all other types)
    activities = Activity.objects.filter(
        organization=org
    ).exclude(
        type=Activity.EMAIL
    ).filter(
        Q(content__icontains=q_str)
    )[:10]

    # 9. Shipments
    shipments = Shipment.objects.filter(
        organization=org
    ).filter(
        Q(tracking_id__icontains=q_str) |
        Q(invoice_number__icontains=q_str) |
        Q(receiver_name__icontains=q_str) |
        Q(sender_name__icontains=q_str) |
        Q(receiver_phone__icontains=q_str) |
        Q(partner_name__icontains=q_str)
    )[:10]

    # 10. Invoices
    invoices = Invoice.objects.filter(
        organization=org
    ).filter(
        Q(invoice_number__icontains=q_str) |
        Q(receiver_name__icontains=q_str) |
        Q(receiver_tel__icontains=q_str)
    )[:10]

    # 11. Receipts
    receipts = Receipt.objects.filter(
        organization=org
    ).filter(
        Q(receipt_number__icontains=q_str) |
        Q(reference_number__icontains=q_str) |
        Q(invoice__invoice_number__icontains=q_str) |
        Q(invoice__receiver_name__icontains=q_str)
    )[:10]

    return {
        "contacts": [
            {"id": str(c.id), "title": f"{c.first_name} {c.last_name}", "subtitle": f"{c.email or ''} | {c.phone or ''}"}
            for c in contacts
        ],
        "tasks": [
            {
                "id": str(t.id),
                "title": t.title,
                "subtitle": f"Status: {t.status} | Priority: {t.priority}",
                "contact_id": str(t.contact_id) if t.contact_id else None,
                "deal_id": str(t.deal_id) if t.deal_id else None
            }
            for t in tasks
        ],
        "projects": [
            {"id": str(p.id), "title": p.name, "subtitle": f"Status: {p.status} | Progress: {p.progress}%"}
            for p in projects
        ],
        "deals": [
            {"id": str(d.id), "title": d.title, "subtitle": f"Value: {d.value} {d.currency} | Status: {d.status}"}
            for d in deals
        ],
        "emails": [
            {"id": str(e.id), "title": "Email Message", "subtitle": e.content[:100]}
            for e in emails
        ],
        "whatsapp": [
            {"id": str(w.id), "title": f"WhatsApp Msg from {w.sender_name}", "subtitle": w.text[:100]}
            for w in whatsapp
        ],
        "documents": [
            {"id": str(d.id), "title": d.name, "subtitle": d.file_url, "file_url": d.file_url}
            for d in documents
        ],
        "activities": [
            {"id": str(a.id), "title": f"{a.type} Activity", "subtitle": a.content[:100]}
            for a in activities
        ],
        "shipments": [
            {
                "id": str(s.id),
                "title": f"Shipment #{s.invoice_number or s.tracking_id or 'ID'}",
                "subtitle": f"{s.receiver_name or 'No Receiver'} | {s.shipment_status} | {s.shipping_type or 'AIR'}"
            }
            for s in shipments
        ],
        "invoices": [
            {
                "id": str(i.id),
                "title": f"Invoice #{i.invoice_number}",
                "subtitle": f"{i.receiver_name or 'Customer'} | ₦{float(i.total_ngn or 0):,.2f} | Status: {i.status}"
            }
            for i in invoices
        ],
        "receipts": [
            {
                "id": str(r.id),
                "title": f"Receipt #{r.receipt_number or r.reference_number or 'RCPT'}",
                "subtitle": f"₦{float(r.amount_paid_ngn or 0):,.2f} | {r.payment_method} | {r.payment_date or ''}"
            }
            for r in receipts
        ],
    }


# ----------------- INVOICES API -----------------

@invoices_router.get("", response=List[InvoiceSchema])
@invoices_router.get("/", response=List[InvoiceSchema])
@paginate(LimitOffsetPagination)
def list_invoices(request, search: Optional[str] = None, status: Optional[str] = None, contact_id: Optional[UUID] = None):
    qs = Invoice.objects.filter(organization=request.user.organization).select_related('contact', 'company', 'deal')
    if search:
        search_term = str(search).strip()
        qs = qs.annotate(
            contact_full_name=Concat('contact__first_name', Value(' '), 'contact__last_name', output_field=CharField()),
            issue_date_str=Cast('issue_date', CharField()),
            due_date_str=Cast('due_date', CharField()),
            created_at_str=Cast('created_at', CharField()),
            total_ngn_str=Cast('total_ngn', CharField()),
            total_gbp_str=Cast('total_gbp', CharField()),
        )
        base_filter = (
            Q(invoice_number__icontains=search_term) |
            Q(receiver_name__icontains=search_term) |
            Q(receiver_email__icontains=search_term) |
            Q(receiver_tel__icontains=search_term) |
            Q(receiver_address__icontains=search_term) |
            Q(sender_name__icontains=search_term) |
            Q(expected_parcel_no__icontains=search_term) |
            Q(parcel_handler__icontains=search_term) |
            Q(contact__first_name__icontains=search_term) |
            Q(contact__last_name__icontains=search_term) |
            Q(contact_full_name__icontains=search_term) |
            Q(contact__phone__icontains=search_term) |
            Q(contact__email__icontains=search_term) |
            Q(notes__icontains=search_term) |
            Q(total_ngn_str__icontains=search_term) |
            Q(total_gbp_str__icontains=search_term) |
            Q(issue_date_str__icontains=search_term) |
            Q(due_date_str__icontains=search_term) |
            Q(created_at_str__icontains=search_term)
        )
        tokens = search_term.split()
        if len(tokens) > 1:
            token_q = Q()
            for t in tokens:
                token_q &= (
                    Q(invoice_number__icontains=t) |
                    Q(receiver_name__icontains=t) |
                    Q(contact__first_name__icontains=t) |
                    Q(contact__last_name__icontains=t) |
                    Q(parcel_handler__icontains=t)
                )
            base_filter |= token_q
            
        digits = re.sub(r'\D', '', search_term)
        if len(digits) >= 4:
            base_filter |= Q(receiver_tel__icontains=digits) | Q(contact__phone__icontains=digits)

        for dt_val in _extract_search_date_terms(search_term):
            base_filter |= (
                Q(issue_date_str__icontains=dt_val) |
                Q(due_date_str__icontains=dt_val) |
                Q(created_at_str__icontains=dt_val)
            )

        qs = qs.filter(base_filter)
    if status:
        qs = qs.filter(status=status)
    if contact_id:
        qs = qs.filter(contact_id=contact_id)
    return qs.order_by('-created_at')

@invoices_router.get("/{id}", response=InvoiceSchema)
@invoices_router.get("/{id}/", response=InvoiceSchema)
def get_invoice(request, id: UUID):
    inv = Invoice.objects.filter(id=id, organization=request.user.organization).select_related('contact', 'company', 'deal').first()
    if not inv:
        raise HttpError(404, "Invoice not found.")
    return inv

@invoices_router.post("", response={201: InvoiceSchema})
@invoices_router.post("/", response={201: InvoiceSchema})
def create_invoice(request, data: InvoiceCreateSchema):
    payload = data.dict()
    contact_id = payload.pop('contact_id', None)
    company_id = payload.pop('company_id', None)
    deal_id = payload.pop('deal_id', None)
    
    if not payload.get('invoice_number'):
        count = Invoice.objects.filter(organization=request.user.organization).count() + 1
        payload['invoice_number'] = f"{count:08d}"

    # Recalculate total_ngn and total_gbp from items and services if present
    items = payload.get('items', []) or []
    services = payload.get('services', []) or []
    
    items_ngn = sum(float(i.get('total_ngn') or i.get('price_ngn') or 0) for i in items if isinstance(i, dict))
    items_gbp = sum(float(i.get('total_gbp') or i.get('price_gbp') or 0) for i in items if isinstance(i, dict))
    services_ngn = sum(float(s.get('price_ngn') or 0) for s in services if isinstance(s, dict))
    services_gbp = sum(float(s.get('price_gbp') or 0) for s in services if isinstance(s, dict))
    
    calc_ngn = items_ngn + services_ngn
    calc_gbp = items_gbp + services_gbp
    if calc_ngn > 0:
        payload['total_ngn'] = calc_ngn
    if calc_gbp > 0:
        payload['total_gbp'] = calc_gbp
        
    contact = None
    if contact_id:
        contact = Contact.objects.filter(id=contact_id, organization=request.user.organization).first()
    company = None
    if company_id:
        company = Company.objects.filter(id=company_id, organization=request.user.organization).first()
    deal = None
    if deal_id:
        deal = Deal.objects.filter(id=deal_id, organization=request.user.organization).first()
        
    inv = Invoice.objects.create(
        organization=request.user.organization,
        contact=contact,
        company=company,
        deal=deal,
        **payload
    )
    return 201, inv

@invoices_router.put("/{id}", response=InvoiceSchema)
@invoices_router.put("/{id}/", response=InvoiceSchema)
def update_invoice(request, id: UUID, data: InvoiceCreateSchema):
    inv = Invoice.objects.filter(id=id, organization=request.user.organization).first()
    if not inv:
        raise HttpError(404, "Invoice not found.")
    payload = data.dict(exclude_unset=True)
    if 'contact_id' in payload:
        cid = payload.pop('contact_id')
        inv.contact = Contact.objects.filter(id=cid, organization=request.user.organization).first() if cid else None
    if 'company_id' in payload:
        cid = payload.pop('company_id')
        inv.company = Company.objects.filter(id=cid, organization=request.user.organization).first() if cid else None
    if 'deal_id' in payload:
        did = payload.pop('deal_id')
        inv.deal = Deal.objects.filter(id=did, organization=request.user.organization).first() if did else None

    items = payload.get('items', inv.items) or []
    services = payload.get('services', inv.services) or []
    items_ngn = sum(float(i.get('total_ngn') or i.get('price_ngn') or 0) for i in items if isinstance(i, dict))
    items_gbp = sum(float(i.get('total_gbp') or i.get('price_gbp') or 0) for i in items if isinstance(i, dict))
    services_ngn = sum(float(s.get('price_ngn') or 0) for s in services if isinstance(s, dict))
    services_gbp = sum(float(s.get('price_gbp') or 0) for s in services if isinstance(s, dict))
    calc_ngn = items_ngn + services_ngn
    calc_gbp = items_gbp + services_gbp
    if calc_ngn > 0:
        payload['total_ngn'] = calc_ngn
    if calc_gbp > 0:
        payload['total_gbp'] = calc_gbp

    for k, v in payload.items():
        setattr(inv, k, v)
    inv.save()
    return inv

@invoices_router.delete("/{id}", response={204: None})
@invoices_router.delete("/{id}/", response={204: None})
def delete_invoice(request, id: UUID):
    inv = Invoice.objects.filter(id=id, organization=request.user.organization).first()
    if not inv:
        raise HttpError(404, "Invoice not found.")
    inv.delete()
    return 204, None

@invoices_router.post("/{id}/mark-paid", response=ReceiptSchema)
@invoices_router.post("/{id}/mark-paid/", response=ReceiptSchema)
def mark_invoice_paid(request, id: UUID, payment_method: Optional[str] = 'BANK_TRANSFER', reference_number: Optional[str] = None):
    inv = Invoice.objects.filter(id=id, organization=request.user.organization).first()
    if not inv:
        raise HttpError(404, "Invoice not found.")
        
    inv.status = Invoice.PAID
    inv.amount_paid = inv.total_ngn if inv.total_ngn > 0 else inv.total_gbp
    inv.save()
    
    rcpt_count = Receipt.objects.filter(organization=request.user.organization).count() + 1
    receipt_no = f"REC-{rcpt_count:08d}"
    
    rcpt = Receipt.objects.create(
        organization=request.user.organization,
        receipt_number=receipt_no,
        invoice=inv,
        contact=inv.contact,
        amount_paid_ngn=inv.total_ngn,
        amount_paid_gbp=inv.total_gbp,
        payment_method=payment_method or 'BANK_TRANSFER',
        reference_number=reference_number or f"REF-{inv.invoice_number}",
        items_summary={
            "invoice_number": inv.invoice_number,
            "receiver_name": inv.receiver_name,
            "expected_parcel_no": inv.expected_parcel_no,
            "items_count": len(inv.items or []),
            "services_count": len(inv.services or [])
        },
        notes=f"Payment receipt for Invoice #{inv.invoice_number}"
    )
    return rcpt


# ----------------- RECEIPTS API -----------------

@receipts_router.get("", response=List[ReceiptSchema])
@receipts_router.get("/", response=List[ReceiptSchema])
@paginate(LimitOffsetPagination)
def list_receipts(request, search: Optional[str] = None):
    qs = Receipt.objects.filter(organization=request.user.organization).select_related('invoice', 'contact')
    if search:
        search_term = str(search).strip()
        qs = qs.annotate(
            contact_full_name=Concat('contact__first_name', Value(' '), 'contact__last_name', output_field=CharField()),
            contact_rev_full_name=Concat('contact__last_name', Value(' '), 'contact__first_name', output_field=CharField()),
            payment_date_str=Cast('payment_date', CharField()),
            created_at_str=Cast('created_at', CharField()),
            amount_ngn_str=Cast('amount_paid_ngn', CharField()),
            amount_gbp_str=Cast('amount_paid_gbp', CharField()),
        )
        base_filter = (
            Q(receipt_number__icontains=search_term) |
            Q(reference_number__icontains=search_term) |
            Q(invoice__invoice_number__icontains=search_term) |
            Q(invoice__receiver_name__icontains=search_term) |
            Q(invoice__receiver_tel__icontains=search_term) |
            Q(invoice__receiver_email__icontains=search_term) |
            Q(invoice__sender_name__icontains=search_term) |
            Q(contact__first_name__icontains=search_term) |
            Q(contact__last_name__icontains=search_term) |
            Q(contact_full_name__icontains=search_term) |
            Q(contact_rev_full_name__icontains=search_term) |
            Q(contact__email__icontains=search_term) |
            Q(contact__phone__icontains=search_term) |
            Q(contact__whatsapp_number__icontains=search_term) |
            Q(payment_method__icontains=search_term) |
            Q(notes__icontains=search_term) |
            Q(amount_ngn_str__icontains=search_term) |
            Q(amount_gbp_str__icontains=search_term) |
            Q(payment_date_str__icontains=search_term) |
            Q(created_at_str__icontains=search_term)
        )
        tokens = search_term.split()
        if len(tokens) > 1:
            token_q = Q()
            for t in tokens:
                token_q &= (
                    Q(receipt_number__icontains=t) |
                    Q(reference_number__icontains=t) |
                    Q(invoice__invoice_number__icontains=t) |
                    Q(invoice__receiver_name__icontains=t) |
                    Q(contact__first_name__icontains=t) |
                    Q(contact__last_name__icontains=t) |
                    Q(payment_method__icontains=t)
                )
            base_filter |= token_q
            
        digits = re.sub(r'\D', '', search_term)
        if len(digits) >= 4:
            base_filter |= (
                Q(invoice__receiver_tel__icontains=digits) |
                Q(contact__phone__icontains=digits) |
                Q(contact__whatsapp_number__icontains=digits)
            )

        for dt_val in _extract_search_date_terms(search_term):
            base_filter |= (
                Q(payment_date_str__icontains=dt_val) |
                Q(created_at_str__icontains=dt_val)
            )

        qs = qs.filter(base_filter)
    return qs.order_by('-payment_date')

@receipts_router.get("/{id}", response=ReceiptSchema)
@receipts_router.get("/{id}/", response=ReceiptSchema)
def get_receipt(request, id: UUID):
    rcpt = Receipt.objects.filter(id=id, organization=request.user.organization).select_related('invoice', 'contact').first()
    if not rcpt:
        raise HttpError(404, "Receipt not found.")
    return rcpt

@receipts_router.post("", response={201: ReceiptSchema})
@receipts_router.post("/", response={201: ReceiptSchema})
def create_receipt(request, data: ReceiptCreateSchema):
    payload = data.dict()
    invoice_id = payload.pop('invoice_id', None)
    contact_id = payload.pop('contact_id', None)
    
    if not payload.get('receipt_number'):
        count = Receipt.objects.filter(organization=request.user.organization).count() + 1
        payload['receipt_number'] = f"REC-{count:08d}"
        
    inv = Invoice.objects.filter(id=invoice_id, organization=request.user.organization).first() if invoice_id else None
    contact = Contact.objects.filter(id=contact_id, organization=request.user.organization).first() if contact_id else None
    
    rcpt = Receipt.objects.create(
        organization=request.user.organization,
        invoice=inv,
        contact=contact,
        **payload
    )
    return 201, rcpt

@receipts_router.delete("/{id}", response={204: None})
@receipts_router.delete("/{id}/", response={204: None})
def delete_receipt(request, id: UUID):
    rcpt = Receipt.objects.filter(id=id, organization=request.user.organization).first()
    if not rcpt:
        raise HttpError(404, "Receipt not found.")
    rcpt.delete()
    return 204, None


# ----------------- SHIPMENTS API -----------------

@shipments_router.get("", response=List[ShipmentSchema])
@shipments_router.get("/", response=List[ShipmentSchema])
def list_shipments(
    request,
    search: Optional[str] = None,
    shipment_status: Optional[str] = None,
    payment_status: Optional[str] = None,
    shipping_type: Optional[str] = None
):
    qs = Shipment.objects.filter(organization=request.user.organization).select_related(
        'sender', 'receiver', 'partner', 'recorded_by'
    )
    if search:
        search_term = str(search).strip()
        qs = qs.annotate(
            receiver_full_name=Concat('receiver__first_name', Value(' '), 'receiver__last_name', output_field=CharField()),
            sender_full_name=Concat('sender__first_name', Value(' '), 'sender__last_name', output_field=CharField()),
            partner_full_name=Concat('partner__first_name', Value(' '), 'partner__last_name', output_field=CharField()),
            recorded_by_full_name=Concat('recorded_by__first_name', Value(' '), 'recorded_by__last_name', output_field=CharField()),
            date_str=Cast('date', CharField()),
            shipment_date_str=Cast('shipment_date', CharField()),
            created_at_str=Cast('created_at', CharField()),
            carton_str=Cast('number_of_carton', CharField()),
        )
        base_filter = (
            Q(tracking_id__icontains=search_term) |
            Q(invoice_number__icontains=search_term) |
            Q(sender_name__icontains=search_term) |
            Q(sender_email__icontains=search_term) |
            Q(sender_phone__icontains=search_term) |
            Q(sender_address__icontains=search_term) |
            Q(receiver_name__icontains=search_term) |
            Q(receiver_email__icontains=search_term) |
            Q(receiver_phone__icontains=search_term) |
            Q(receiver_address__icontains=search_term) |
            Q(partner_name__icontains=search_term) |
            Q(sender__first_name__icontains=search_term) |
            Q(sender__last_name__icontains=search_term) |
            Q(sender_full_name__icontains=search_term) |
            Q(receiver__first_name__icontains=search_term) |
            Q(receiver__last_name__icontains=search_term) |
            Q(receiver_full_name__icontains=search_term) |
            Q(partner__first_name__icontains=search_term) |
            Q(partner__last_name__icontains=search_term) |
            Q(partner_full_name__icontains=search_term) |
            Q(recorded_by__first_name__icontains=search_term) |
            Q(recorded_by__last_name__icontains=search_term) |
            Q(recorded_by__email__icontains=search_term) |
            Q(recorded_by_full_name__icontains=search_term) |
            Q(packager__icontains=search_term) |
            Q(shipping_type__icontains=search_term) |
            Q(shipment_status__icontains=search_term) |
            Q(payment_status__icontains=search_term) |
            Q(date_str__icontains=search_term) |
            Q(shipment_date_str__icontains=search_term) |
            Q(created_at_str__icontains=search_term) |
            Q(carton_str__icontains=search_term)
        )
        
        tokens = search_term.split()
        if len(tokens) > 1:
            token_q = Q()
            for t in tokens:
                token_q &= (
                    Q(tracking_id__icontains=t) |
                    Q(invoice_number__icontains=t) |
                    Q(sender_name__icontains=t) |
                    Q(receiver_name__icontains=t) |
                    Q(sender__first_name__icontains=t) |
                    Q(sender__last_name__icontains=t) |
                    Q(receiver__first_name__icontains=t) |
                    Q(receiver__last_name__icontains=t) |
                    Q(partner_name__icontains=t) |
                    Q(recorded_by__first_name__icontains=t) |
                    Q(recorded_by__last_name__icontains=t) |
                    Q(packager__icontains=t) |
                    Q(shipment_status__icontains=t)
                )
            base_filter |= token_q
            
        digits = re.sub(r'\D', '', search_term)
        if len(digits) >= 4:
            base_filter |= (
                Q(sender_phone__icontains=digits) |
                Q(receiver_phone__icontains=digits) |
                Q(sender__phone__icontains=digits) |
                Q(receiver__phone__icontains=digits)
            )

        for dt_val in _extract_search_date_terms(search_term):
            base_filter |= (
                Q(date_str__icontains=dt_val) |
                Q(shipment_date_str__icontains=dt_val) |
                Q(created_at_str__icontains=dt_val)
            )

        qs = qs.filter(base_filter)
    if shipment_status:
        qs = qs.filter(shipment_status=shipment_status)
    if payment_status:
        qs = qs.filter(payment_status=payment_status)
    if shipping_type:
        qs = qs.filter(shipping_type=shipping_type)
    return qs.order_by('-created_at')


def _resolve_or_create_contact_from_shipment(
    organization,
    contact_id=None,
    name=None,
    phone=None,
    email=None,
    address=None,
    default_role_label="Contact",
    assigned_to=None
):
    """
    Resolves an existing Contact or creates a new Contact from shipment sender/receiver details.
    - If contact_id is provided, loads the contact and updates any missing address/phone/email.
    - If contact_id is not provided, but manual info is entered:
        1. Checks for an existing Contact by phone, email, or first+last name in the organization.
        2. If found, links to it and fills in any empty fields.
        3. If not found, creates a new Contact in the organization with status CUSTOMER and source 'Shipment Booking'.
    """
    clean_name = str(name).strip() if name else ""
    clean_phone = str(phone).strip() if phone else ""
    clean_email = str(email).strip() if email else ""
    clean_address = str(address).strip() if address else ""

    if contact_id:
        contact = Contact.objects.filter(id=contact_id, organization=organization).first()
        if contact:
            updated = False
            if clean_address and not contact.address:
                contact.address = clean_address
                updated = True
            if clean_phone and not contact.phone:
                contact.phone = clean_phone[:20]
                updated = True
            if clean_email and not contact.email:
                contact.email = clean_email[:254]
                updated = True
            if updated:
                contact.save()
            return contact

    # If no contact_id and no manual fields provided, nothing to create
    if not (clean_name or clean_phone or clean_email or clean_address):
        return None

    # Parse first_name and last_name
    if clean_name:
        name_parts = clean_name.split()
        if len(name_parts) >= 2:
            first_name = name_parts[0][:150]
            last_name = " ".join(name_parts[1:])[:150]
        else:
            first_name = clean_name[:150]
            last_name = "."
    else:
        first_name = (clean_phone or clean_email or default_role_label)[:150]
        last_name = "."

    # Check for existing contact by phone, email, or exact name
    existing_contact = None
    if clean_phone:
        existing_contact = Contact.objects.filter(
            organization=organization,
            phone=clean_phone[:20]
        ).first()
        if not existing_contact:
            compact_phone = clean_phone.replace(" ", "").replace("-", "")[:20]
            if compact_phone != clean_phone[:20]:
                existing_contact = Contact.objects.filter(
                    organization=organization,
                    phone=compact_phone
                ).first()

    if not existing_contact and clean_email:
        existing_contact = Contact.objects.filter(
            organization=organization,
            email__iexact=clean_email
        ).first()

    if not existing_contact and clean_name and last_name != ".":
        existing_contact = Contact.objects.filter(
            organization=organization,
            first_name__iexact=first_name,
            last_name__iexact=last_name
        ).first()

    if existing_contact:
        contact = existing_contact
        updated = False
        if clean_address and not contact.address:
            contact.address = clean_address
            updated = True
        if clean_phone and not contact.phone:
            contact.phone = clean_phone[:20]
            updated = True
        if clean_email and not contact.email:
            contact.email = clean_email[:254]
            updated = True
        if updated:
            contact.save()
        return contact

    # Create new Contact
    contact = Contact.objects.create(
        organization=organization,
        first_name=first_name,
        last_name=last_name,
        email=clean_email[:254] if clean_email else None,
        phone=clean_phone[:20] if clean_phone else None,
        whatsapp_number=clean_phone[:50] if clean_phone else None,
        address=clean_address or None,
        status=Contact.CUSTOMER,
        source="Shipment Booking",
        assigned_to=assigned_to
    )
    return contact


@shipments_router.post("", response={201: ShipmentSchema})
@shipments_router.post("/", response={201: ShipmentSchema})
def create_shipment(request, data: ShipmentCreateSchema):
    payload = data.dict(exclude_unset=True)

    def parse_uuid(val):
        if val and str(val).strip():
            try:
                return UUID(str(val).strip())
            except (ValueError, TypeError):
                return None
        return None

    sender_id = parse_uuid(payload.pop('sender_id', None))
    receiver_id = parse_uuid(payload.pop('receiver_id', None))
    partner_id = parse_uuid(payload.pop('partner_id', None))
    recorded_by_id = parse_uuid(payload.pop('recorded_by_id', None))

    # Resolve or create contacts for sender and receiver (auto-saving manual input to contacts)
    current_user = request.user if getattr(request.user, 'is_authenticated', False) else None

    sender_contact = _resolve_or_create_contact_from_shipment(
        organization=request.user.organization,
        contact_id=sender_id,
        name=payload.get('sender_name'),
        phone=payload.get('sender_phone'),
        email=payload.get('sender_email'),
        address=payload.get('sender_address'),
        default_role_label="Sender",
        assigned_to=current_user
    )
    if sender_contact:
        sender_id = sender_contact.id
        if not payload.get('sender_name'):
            payload['sender_name'] = f"{sender_contact.first_name} {sender_contact.last_name if sender_contact.last_name != '.' else ''}".strip()
        if not payload.get('sender_phone') and sender_contact.phone:
            payload['sender_phone'] = sender_contact.phone
        if not payload.get('sender_email') and sender_contact.email:
            payload['sender_email'] = sender_contact.email
        if not payload.get('sender_address') and sender_contact.address:
            payload['sender_address'] = sender_contact.address

    receiver_contact = _resolve_or_create_contact_from_shipment(
        organization=request.user.organization,
        contact_id=receiver_id,
        name=payload.get('receiver_name'),
        phone=payload.get('receiver_phone'),
        email=payload.get('receiver_email'),
        address=payload.get('receiver_address'),
        default_role_label="Receiver",
        assigned_to=current_user
    )
    if receiver_contact:
        receiver_id = receiver_contact.id
        if not payload.get('receiver_name'):
            payload['receiver_name'] = f"{receiver_contact.first_name} {receiver_contact.last_name if receiver_contact.last_name != '.' else ''}".strip()
        if not payload.get('receiver_phone') and receiver_contact.phone:
            payload['receiver_phone'] = receiver_contact.phone
        if not payload.get('receiver_email') and receiver_contact.email:
            payload['receiver_email'] = receiver_contact.email
        if not payload.get('receiver_address') and receiver_contact.address:
            payload['receiver_address'] = receiver_contact.address

    shipment_date_val = payload.pop('shipment_date', None)
    date_val = payload.pop('date', None)
    effective_date = shipment_date_val or date_val
    if effective_date and str(effective_date).strip():
        c_date = str(effective_date).strip()
        payload['date'] = c_date
        payload['shipment_date'] = c_date
    else:
        payload['date'] = None
        payload['shipment_date'] = None

    # Clean up empty strings for optional text fields
    for field in ['sender_name', 'sender_phone', 'sender_email', 'sender_address',
                  'receiver_name', 'receiver_phone', 'receiver_email', 'receiver_address',
                  'invoice_number', 'partner_name', 'item_received',
                  'items_shipped', 'items_recieved', 'tracking_id', 'dpd_tracking_number',
                  'payment_reference_number', 'note', 'packager']:
        if field in payload and payload[field] is not None and str(payload[field]).strip() == '':
            payload[field] = None

    # Auto-generate invoice_number in format: MINT/MONTH_3/DAY_3/NUMBER (e.g. MINT/SEP/FRI/1001)
    if not payload.get('invoice_number'):
        from datetime import datetime
        month_str = timezone.now().strftime('%b').upper()
        day_str = timezone.now().strftime('%a').upper()
        target_d = payload.get('shipment_date') or payload.get('date')
        if target_d:
            try:
                dt = datetime.strptime(str(target_d).strip(), '%Y-%m-%d')
                month_str = dt.strftime('%b').upper()
                day_str = dt.strftime('%a').upper()
            except Exception:
                pass
        count = Shipment.objects.filter(organization=request.user.organization).count() + 1001
        payload['invoice_number'] = f"MINT-{month_str}-{day_str}-{count}"

    # Synchronize dpd_tracking_number with tracking_id if present
    if payload.get('dpd_tracking_number') and not payload.get('tracking_id'):
        payload['tracking_id'] = payload['dpd_tracking_number']

    target_d = effective_date or payload.get('shipment_date') or payload.get('date')
    manifest = get_or_create_daily_manifest(request.user.organization, target_d)

    shipment = Shipment.objects.create(
        organization=request.user.organization,
        manifest=manifest,
        sender_id=sender_id,
        receiver_id=receiver_id,
        partner_id=partner_id,
        recorded_by_id=recorded_by_id or request.user.id,
        **payload
    )
    try:
        sync_shipment_invoice(shipment)
    except Exception as e:
        print(f"Failed to auto-sync invoice for shipment {shipment.id}: {e}")

    shipment = Shipment.objects.select_related('manifest', 'sender', 'receiver', 'partner', 'recorded_by').get(id=shipment.id)
    return 201, shipment


@shipments_router.put("/{id}", response=ShipmentSchema)
@shipments_router.put("/{id}/", response=ShipmentSchema)
def update_shipment(request, id: UUID, data: ShipmentCreateSchema):
    shipment = Shipment.objects.filter(id=id, organization=request.user.organization).first()
    if not shipment:
        raise HttpError(404, "Shipment not found.")

    payload = data.dict(exclude_unset=True)

    def parse_uuid(val):
        if val and str(val).strip():
            try:
                return UUID(str(val).strip())
            except (ValueError, TypeError):
                return None
        return None

    current_user = request.user if getattr(request.user, 'is_authenticated', False) else None

    if 'sender_id' in payload or any(k in payload for k in ['sender_name', 'sender_phone', 'sender_email', 'sender_address']):
        s_id = parse_uuid(payload.pop('sender_id')) if 'sender_id' in payload else shipment.sender_id
        sender_contact = _resolve_or_create_contact_from_shipment(
            organization=request.user.organization,
            contact_id=s_id,
            name=payload.get('sender_name', shipment.sender_name),
            phone=payload.get('sender_phone', shipment.sender_phone),
            email=payload.get('sender_email', shipment.sender_email),
            address=payload.get('sender_address', shipment.sender_address),
            default_role_label="Sender",
            assigned_to=current_user
        )
        if sender_contact:
            shipment.sender = sender_contact
            shipment.sender_id = sender_contact.id

    if 'receiver_id' in payload or any(k in payload for k in ['receiver_name', 'receiver_phone', 'receiver_email', 'receiver_address']):
        r_id = parse_uuid(payload.pop('receiver_id')) if 'receiver_id' in payload else shipment.receiver_id
        receiver_contact = _resolve_or_create_contact_from_shipment(
            organization=request.user.organization,
            contact_id=r_id,
            name=payload.get('receiver_name', shipment.receiver_name),
            phone=payload.get('receiver_phone', shipment.receiver_phone),
            email=payload.get('receiver_email', shipment.receiver_email),
            address=payload.get('receiver_address', shipment.receiver_address),
            default_role_label="Receiver",
            assigned_to=current_user
        )
        if receiver_contact:
            shipment.receiver = receiver_contact
            shipment.receiver_id = receiver_contact.id

    if 'partner_id' in payload:
        p_id = parse_uuid(payload.pop('partner_id'))
        if p_id:
            shipment.partner_id = p_id
    if 'recorded_by_id' in payload:
        rec_id = parse_uuid(payload.pop('recorded_by_id'))
        if rec_id:
            shipment.recorded_by_id = rec_id

    shipment_date_val = payload.pop('shipment_date', None)
    date_val = payload.pop('date', None)
    effective_date = shipment_date_val or date_val
    if effective_date and str(effective_date).strip():
        c_str = str(effective_date).strip()[:10]
        try:
            parsed_d = datetime.strptime(c_str, '%Y-%m-%d').date()
            payload['date'] = parsed_d
            payload['shipment_date'] = parsed_d
            target_d = parsed_d
        except Exception:
            payload['date'] = c_str
            payload['shipment_date'] = c_str
            target_d = c_str
    else:
        target_d = shipment.shipment_date or shipment.date

    for field in ['sender_name', 'sender_phone', 'sender_email', 'sender_address',
                  'receiver_name', 'receiver_phone', 'receiver_email', 'receiver_address',
                  'invoice_number', 'partner_name', 'item_received',
                  'items_shipped', 'items_recieved', 'tracking_id', 'dpd_tracking_number',
                  'payment_reference_number', 'note', 'packager']:
        if field in payload and payload[field] is not None and str(payload[field]).strip() == '':
            payload[field] = None

    if payload.get('dpd_tracking_number') and not payload.get('tracking_id'):
        payload['tracking_id'] = payload['dpd_tracking_number']

    if not shipment.manifest or effective_date:
        shipment.manifest = get_or_create_daily_manifest(request.user.organization, target_d)

    for attr, value in payload.items():
        setattr(shipment, attr, value)

    shipment.save()

    try:
        sync_shipment_invoice(shipment)
    except Exception as e:
        print(f"Failed to auto-sync invoice for updated shipment {shipment.id}: {e}")

    shipment = Shipment.objects.select_related('manifest', 'sender', 'receiver', 'partner', 'recorded_by').get(id=shipment.id)
    return shipment


def get_or_create_daily_manifest(organization, shipment_date_val):
    if not shipment_date_val:
        target_date = timezone.localdate()
    elif isinstance(shipment_date_val, (date, datetime)):
        target_date = shipment_date_val if isinstance(shipment_date_val, date) else shipment_date_val.date()
    else:
        try:
            target_date = datetime.strptime(str(shipment_date_val).strip()[:10], '%Y-%m-%d').date()
        except Exception:
            target_date = timezone.localdate()

    import secrets
    date_str = target_date.strftime("%Y%m%d")
    rand_suffix = secrets.token_hex(2).upper()
    default_code = f"MANIFEST-{date_str}-{rand_suffix}"

    manifest, created = DailyManifest.objects.get_or_create(
        organization=organization,
        date=target_date,
        defaults={'access_code': default_code}
    )

    if not manifest.access_code or str(manifest.access_code).strip() == '':
        manifest.access_code = default_code
        manifest.save(update_fields=['access_code'])

    return manifest

def sync_shipment_invoice(shipment):
    if not shipment or not shipment.invoice_number:
        return None

    is_gbp = (shipment.currency == 'GBP')
    conversion_rate = float(shipment.conversion_rate or 2000)
    if conversion_rate <= 0:
        conversion_rate = 2000.0

    org = shipment.organization
    amount_num = float(shipment.amount or 0)
    extra_charges_val = float(getattr(shipment, 'extra_charges', 0.0) or 0.0)

    if extra_charges_val > 0:
        if is_gbp:
            extra_gbp = round(extra_charges_val, 2)
            extra_ngn = round(extra_charges_val * conversion_rate, 2)
        else:
            extra_ngn = round(extra_charges_val, 2)
            extra_gbp = round(extra_charges_val / conversion_rate, 2) if conversion_rate > 0 else 0.0
    else:
        extra_ngn = 0.0
        extra_gbp = 0.0

    # Determine per_kg rate cleanly
    weight_val = float(shipment.weight_kg or 0)
    per_kg_price_val = getattr(shipment, 'per_kg_price', None)
    per_kg_curr = getattr(shipment, 'per_kg_currency', 'GBP') or 'GBP'

    if per_kg_price_val is not None and float(per_kg_price_val) > 0:
        raw_per_kg = float(per_kg_price_val)
        if per_kg_curr == 'NGN':
            per_kg_ngn = round(raw_per_kg, 2)
            per_kg_gbp = round(raw_per_kg / conversion_rate, 2)
        else:
            per_kg_gbp = round(raw_per_kg, 2)
            per_kg_ngn = round(raw_per_kg * conversion_rate, 2)
    else:
        if shipment.is_promo and getattr(org, 'promo_rate', 0.0) and float(org.promo_rate) > 0:
            base_rate = float(org.promo_rate)
        elif shipment.shipping_type == 'SEA' and getattr(org, 'sea_shipping_rate', 0.0) and float(org.sea_shipping_rate) > 0:
            base_rate = float(org.sea_shipping_rate)
        elif (shipment.partner_id or shipment.partner_name) and getattr(org, 'partner_per_kg_price', 0.0) and float(org.partner_per_kg_price) > 0:
            base_rate = float(org.partner_per_kg_price)
        else:
            base_rate = float(getattr(org, 'per_kg_price', 0.0) or 3.90)

        per_kg_gbp = round(base_rate, 2)
        per_kg_ngn = round(base_rate * conversion_rate, 2)

    # Standard per-kg rate for strikethrough comparison
    std_base_per_kg = float(getattr(org, 'per_kg_price', 0.0) or 3.90) if org else 3.90
    std_per_kg_gbp = round(std_base_per_kg, 2)
    std_per_kg_ngn = round(std_base_per_kg * conversion_rate, 2)

    items_gbp = round(weight_val * per_kg_gbp, 2)
    items_ngn = round(weight_val * per_kg_ngn, 2)
    std_items_gbp = round(weight_val * std_per_kg_gbp, 2)
    std_items_ngn = round(weight_val * std_per_kg_ngn, 2)

    r_name = shipment.receiver_name or (f"{shipment.receiver.first_name or ''} {shipment.receiver.last_name or ''}".strip() if shipment.receiver else None)
    r_phone = shipment.receiver_phone or (shipment.receiver.phone if shipment.receiver else None)
    r_email = shipment.receiver_email or (shipment.receiver.email if shipment.receiver else None)
    r_addr = shipment.receiver_address or (shipment.receiver.address if shipment.receiver else None)

    s_name = shipment.sender_name or (f"{shipment.sender.first_name or ''} {shipment.sender.last_name or ''}".strip() if shipment.sender else None)
    s_phone = shipment.sender_phone or (shipment.sender.phone if shipment.sender else None)
    s_email = shipment.sender_email or (shipment.sender.email if shipment.sender else None)
    s_addr = shipment.sender_address or (shipment.sender.address if shipment.sender else None)

    rec_name = r_name or s_name or 'Valued Client'
    rec_phone = r_phone or s_phone or 'N/A'
    rec_email = r_email or s_email or 'N/A'
    rec_addr = r_addr or s_addr or 'N/A'

    item_nature = shipment.item_received or shipment.items_shipped or 'CARGO / PARCEL'
    dos_date = str(shipment.shipment_date or shipment.date or timezone.localdate())

    ds_parcels = max(1, shipment.number_of_carton or 1)
    doorstep_rate_gbp = float(getattr(org, 'doorstep_rate', 0.0) or 0.0) if org else 0.0
    if doorstep_rate_gbp <= 0.0:
        doorstep_rate_gbp = 15.0
    std_ds_gbp = round(ds_parcels * doorstep_rate_gbp, 2) if shipment.has_doorstep_delivery else 0.0
    std_ds_ngn = round(std_ds_gbp * conversion_rate, 2)

    if shipment.has_doorstep_delivery:
        if shipment.promo_doorstep_fee is not None:
            raw_ds = float(shipment.promo_doorstep_fee)
            ds_gbp = round(ds_parcels * raw_ds, 2)
            ds_ngn = round(ds_gbp * conversion_rate, 2)
        else:
            ds_gbp = std_ds_gbp
            ds_ngn = std_ds_ngn
    else:
        ds_gbp = 0.0
        ds_ngn = 0.0

    parcel_rate_ngn = float(getattr(org, 'parcel_rate', 0.0) or 0.0) if org else 0.0
    if parcel_rate_ngn <= 0.0:
        parcel_rate_ngn = 3000.0
    pkg_parcels = max(1, shipment.number_of_carton or 1)
    std_pkg_ngn = round(pkg_parcels * parcel_rate_ngn, 2) if (getattr(shipment, 'has_packaging', False) and parcel_rate_ngn > 0) else 0.0
    std_pkg_gbp = round(std_pkg_ngn / conversion_rate, 2) if (conversion_rate > 0 and std_pkg_ngn > 0) else 0.0

    if getattr(shipment, 'has_packaging', False):
        if shipment.promo_packaging_fee is not None:
            raw_pkg = float(shipment.promo_packaging_fee)
            pkg_ngn = round(pkg_parcels * raw_pkg, 2)
            pkg_gbp = round(pkg_ngn / conversion_rate, 2) if conversion_rate > 0 else 0.0
        else:
            pkg_ngn = std_pkg_ngn
            pkg_gbp = std_pkg_gbp
    else:
        pkg_ngn = 0.0
        pkg_gbp = 0.0

    services = []
    sn_counter = 1

    if getattr(shipment, 'has_packaging', False):
        pkg_service = {
            'sn': sn_counter,
            'service_name': 'Packaging',
            'price_ngn': pkg_ngn,
            'price_gbp': pkg_gbp
        }
        if shipment.is_promo and std_pkg_ngn > pkg_ngn:
            pkg_service['original_price_ngn'] = std_pkg_ngn
            pkg_service['original_price_gbp'] = std_pkg_gbp
        services.append(pkg_service)
        sn_counter += 1

    if shipment.has_doorstep_delivery:
        ds_service = {
            'sn': sn_counter,
            'service_name': 'Doorstep Delivery',
            'price_ngn': ds_ngn,
            'price_gbp': ds_gbp
        }
        if shipment.is_promo and std_ds_ngn > ds_ngn:
            ds_service['original_price_ngn'] = std_ds_ngn
            ds_service['original_price_gbp'] = std_ds_gbp
        services.append(ds_service)
        sn_counter += 1

    if extra_charges_val > 0:
        extra_service = {
            'sn': sn_counter,
            'service_name': 'Extra Charges',
            'price_ngn': extra_ngn,
            'price_gbp': extra_gbp
        }
        services.append(extra_service)
        sn_counter += 1

    item_dict = {
        'dos': dos_date,
        'nature_of_item': item_nature.upper(),
        'weight_kg': weight_val,
        'rate_per_kg_gbp': per_kg_gbp,
        'rate_per_kg_ngn': per_kg_ngn,
        'unit_price_gbp': per_kg_gbp,
        'unit_price_ngn': per_kg_ngn,
        'price_gbp': per_kg_gbp,
        'price_ngn': per_kg_ngn,
        'total_gbp': items_gbp,
        'total_ngn': items_ngn
    }
    if shipment.is_promo and std_items_ngn > items_ngn:
        item_dict['original_price_ngn'] = std_items_ngn
        item_dict['original_price_gbp'] = std_items_gbp

    items = [item_dict]

    # Calculate actual totals from item + services
    subtotal_ngn = round(items_ngn + pkg_ngn + ds_ngn + extra_ngn, 2)
    subtotal_gbp = round(items_gbp + pkg_gbp + ds_gbp + extra_gbp, 2)

    discount_pct = float(getattr(shipment, 'discount_percentage', 0.0) or 0.0)
    if discount_pct > 0:
        discount_ngn = round(subtotal_ngn * (discount_pct / 100.0), 2)
        discount_gbp = round(subtotal_gbp * (discount_pct / 100.0), 2)
        total_ngn = max(0.0, round(subtotal_ngn - discount_ngn, 2))
        total_gbp = max(0.0, round(subtotal_gbp - discount_gbp, 2))
    else:
        total_ngn = subtotal_ngn
        total_gbp = subtotal_gbp

    std_total_ngn = round(std_items_ngn + std_pkg_ngn + std_ds_ngn, 2)
    std_total_gbp = round(std_items_gbp + std_pkg_gbp + std_ds_gbp, 2)

    orig_total_ngn = std_total_ngn if (shipment.is_promo and std_total_ngn > total_ngn) else None
    orig_total_gbp = std_total_gbp if (shipment.is_promo and std_total_gbp > total_gbp) else None

    inv_status = Invoice.PAID if shipment.payment_status == 'PAID' else Invoice.DRAFT
    issue_date = shipment.shipment_date or shipment.date or timezone.localdate()

    recorded_by_name = ""
    if shipment.recorded_by:
        recorded_by_name = f"{shipment.recorded_by.first_name or ''} {shipment.recorded_by.last_name or ''}".strip() or shipment.recorded_by.email
    elif shipment.packager:
        recorded_by_name = shipment.packager
    elif shipment.partner_name:
        recorded_by_name = shipment.partner_name

    parcel_handler_val = recorded_by_name or ""

    inv = Invoice.objects.filter(
        organization=shipment.organization,
        invoice_number=shipment.invoice_number
    ).first()

    if not inv:
        inv = Invoice.objects.create(
            organization=shipment.organization,
            invoice_number=shipment.invoice_number,
            contact=shipment.receiver or shipment.sender,
            receiver_name=rec_name,
            receiver_tel=rec_phone,
            receiver_email=rec_email,
            receiver_address=rec_addr,
            sender_name=s_name,
            sender_tel=s_phone,
            sender_email=s_email,
            sender_address=s_addr,
            total_value_items=shipment.value or 0,
            expected_parcel_no=str(shipment.number_of_carton or 1),
            parcel_handler=parcel_handler_val,
            items=items,
            services=services,
            total_ngn=round(total_ngn, 2),
            total_gbp=round(total_gbp, 2),
            original_total_ngn=orig_total_ngn,
            original_total_gbp=orig_total_gbp,
            is_promo=bool(getattr(shipment, 'is_promo', False)),
            amount_paid=round(total_ngn, 2) if inv_status == Invoice.PAID else 0,
            currency=shipment.currency or 'NGN',
            issue_date=issue_date,
            status=inv_status,
            video_link=shipment.video_link,
            notes=shipment.note or ''
        )
    else:
        inv.contact = shipment.receiver or shipment.sender
        inv.receiver_name = rec_name
        inv.receiver_tel = rec_phone
        inv.receiver_email = rec_email
        inv.receiver_address = rec_addr
        inv.sender_name = s_name
        inv.sender_tel = s_phone
        inv.sender_email = s_email
        inv.sender_address = s_addr
        inv.total_value_items = shipment.value or 0
        inv.expected_parcel_no = str(shipment.number_of_carton or 1)
        inv.parcel_handler = parcel_handler_val
        inv.items = items
        inv.services = services
        inv.total_ngn = round(total_ngn, 2)
        inv.total_gbp = round(total_gbp, 2)
        inv.original_total_ngn = orig_total_ngn
        inv.original_total_gbp = orig_total_gbp
        inv.is_promo = bool(getattr(shipment, 'is_promo', False))
        inv.amount_paid = round(total_ngn, 2) if inv_status == Invoice.PAID else 0
        inv.currency = shipment.currency or 'NGN'
        inv.issue_date = issue_date
        inv.status = inv_status
        inv.video_link = shipment.video_link
        inv.notes = shipment.note or ''
        if inv_status == Invoice.PAID:
            inv.amount_paid = round(total_ngn, 2)
        if issue_date:
            inv.issue_date = issue_date
        inv.save()

    return inv

@shipments_router.get("/manifest/by-date/{date_str}", response=dict)
@shipments_router.get("/manifest/by-date/{date_str}/", response=dict)
def get_or_create_manifest_by_date(request, date_str: str):
    manifest = get_or_create_daily_manifest(request.user.organization, date_str)
    return {
        "date": str(manifest.date),
        "access_code": manifest.access_code
    }

@shipments_router.get("/manifest/{access_code}", response=DailyManifestLookupResponseSchema, auth=None)
@shipments_router.get("/manifest/{access_code}/", response=DailyManifestLookupResponseSchema, auth=None)
def get_daily_manifest_by_access_code(request, access_code: str):
    manifest = DailyManifest.objects.filter(access_code__iexact=access_code).first()
    if not manifest:
        raise HttpError(404, f"Manifest with access code '{access_code}' not found.")

    shipments_qs = Shipment.objects.filter(manifest=manifest).select_related('receiver', 'sender').order_by('created_at')

    formatted_shipments = []
    for idx, s in enumerate(shipments_qs, start=1):
        sender_name = s.sender_name or (
            f"{s.sender.first_name} {s.sender.last_name}".strip() if s.sender else None
        )
        sender_address = s.sender_address or (s.sender.address if s.sender else None)
        receiver_name = s.receiver_name or (
            f"{s.receiver.first_name} {s.receiver.last_name}".strip() if s.receiver else None
        )
        receiver_address = s.receiver_address or (s.receiver.address if s.receiver else None)
        item_shipped = s.items_shipped or s.item_received or s.items_recieved
        quantity = s.number_of_carton or 1
        weight = float(s.weight_kg or 0.0)
        phone_number = s.receiver_phone or (s.receiver.phone if s.receiver else None)
        dpd_trk = getattr(s, 'dpd_tracking_number', None) or s.tracking_id or None
        pay_ref = getattr(s, 'payment_reference_number', None) or None

        formatted_shipments.append(
            DailyManifestItemSchema(
                id=s.id,
                sn=idx,
                tracking_number=dpd_trk,
                dpd_tracking_number=dpd_trk,
                payment_reference_number=pay_ref,
                sender_name=sender_name,
                sender_address=sender_address,
                receiver_name=receiver_name,
                item_shipped=item_shipped,
                quantity=quantity,
                weight=weight,
                phone_number=phone_number,
                receiver_address=receiver_address,
                delivery_address=receiver_address,
                is_received_by_customer=getattr(s, 'is_received_by_customer', False),
                shipment_status=s.shipment_status or 'PENDING'
            )
        )

    return {
        "date": str(manifest.date),
        "access_code": manifest.access_code,
        "shipments": formatted_shipments
    }

@shipments_router.patch("/manifest/shipment/{id}/toggle-received", response=dict, auth=None)
@shipments_router.patch("/manifest/shipment/{id}/toggle-received/", response=dict, auth=None)
def toggle_shipment_received_status(request, id: UUID):
    shipment = Shipment.objects.filter(id=id).first()
    if not shipment:
        raise HttpError(404, "Shipment not found.")

    new_state = not getattr(shipment, 'is_received_by_customer', False)
    shipment.is_received_by_customer = new_state
    if new_state:
        shipment.shipment_status = 'DELIVERED'
    else:
        if shipment.shipment_status == 'DELIVERED':
            shipment.shipment_status = 'PENDING'

    shipment.save(update_fields=['is_received_by_customer', 'shipment_status', 'updated_at'])

    return {
        "id": str(shipment.id),
        "is_received_by_customer": shipment.is_received_by_customer,
        "shipment_status": shipment.shipment_status
    }

@shipments_router.get("/{id}", response=ShipmentSchema)
@shipments_router.get("/{id}/", response=ShipmentSchema)
def get_shipment(request, id: UUID):
    shipment = Shipment.objects.filter(id=id, organization=request.user.organization).first()
    if not shipment:
        raise HttpError(404, "Shipment not found.")
    return shipment



@shipments_router.delete("/{id}", response={204: None})
@shipments_router.delete("/{id}/", response={204: None})
def delete_shipment(request, id: UUID):
    shipment = Shipment.objects.filter(id=id, organization=request.user.organization).first()
    if not shipment:
        raise HttpError(404, "Shipment not found.")
    shipment.delete()
    return 204, None


# ----------------- SHIPMENT ESCALATIONS API -----------------

@shipment_escalations_router.get("", response=List[ShipmentEscalationSchema])
@shipment_escalations_router.get("/", response=List[ShipmentEscalationSchema])
def list_shipment_escalations(
    request,
    search: Optional[str] = None,
    shipment_id: Optional[UUID] = None,
    customer_id: Optional[UUID] = None,
    escalation_type: Optional[str] = None,
    priority: Optional[str] = None,
    status: Optional[str] = None,
    escalation_to_id: Optional[UUID] = None
):
    qs = ShipmentEscalation.objects.filter(organization=request.user.organization).select_related(
        'shipment', 'customer', 'escalation_to', 'created_by'
    )
    if search:
        search_term = str(search).strip()
        qs = qs.annotate(
            created_by_full_name=Concat('created_by__first_name', Value(' '), 'created_by__last_name', output_field=CharField()),
        ).filter(
            Q(customer_name__icontains=search_term) |
            Q(complaint_summary__icontains=search_term) |
            Q(internal__icontains=search_term) |
            Q(resolution__icontains=search_term) |
            Q(shipment__tracking_id__icontains=search_term) |
            Q(shipment__invoice_number__icontains=search_term) |
            Q(created_by__first_name__icontains=search_term) |
            Q(created_by__last_name__icontains=search_term) |
            Q(created_by__email__icontains=search_term) |
            Q(created_by_full_name__icontains=search_term)
        )
    if shipment_id:
        qs = qs.filter(shipment_id=shipment_id)
    if customer_id:
        qs = qs.filter(customer_id=customer_id)
    if escalation_type:
        qs = qs.filter(escalation_type=escalation_type)
    if priority:
        qs = qs.filter(priority=priority)
    if status:
        qs = qs.filter(status=status)
    if escalation_to_id:
        qs = qs.filter(escalation_to_id=escalation_to_id)

    return qs.order_by('-created_at')

@shipment_escalations_router.post("", response={201: ShipmentEscalationSchema})
@shipment_escalations_router.post("/", response={201: ShipmentEscalationSchema})
def create_shipment_escalation(request, data: ShipmentEscalationCreateSchema):
    payload = data.dict(exclude_unset=True)

    def parse_uuid(val):
        if val and str(val).strip():
            try:
                return UUID(str(val).strip())
            except (ValueError, TypeError):
                return None
        return None

    shipment_id = parse_uuid(payload.pop('shipment_id', None))
    customer_id = parse_uuid(payload.pop('customer_id', None))
    escalation_to_id = parse_uuid(payload.pop('escalation_to_id', None))

    date_val = payload.pop('date', None)
    if date_val and str(date_val).strip():
        payload['date'] = str(date_val).strip()
    else:
        payload['date'] = timezone.localdate()

    res_date = payload.pop('resolution_date', None)
    if res_date and str(res_date).strip():
        payload['resolution_date'] = str(res_date).strip()
    else:
        payload['resolution_date'] = None

    shipment = Shipment.objects.filter(id=shipment_id, organization=request.user.organization).first() if shipment_id else None
    customer = Contact.objects.filter(id=customer_id, organization=request.user.organization).first() if customer_id else None
    escalation_to = User.objects.filter(id=escalation_to_id, organization=request.user.organization).first() if escalation_to_id else None

    # If customer object exists, set customer_name if not provided
    if customer and not payload.get('customer_name'):
        fullName = f"{customer.first_name} {customer.last_name if customer.last_name != '.' else ''}".strip()
        payload['customer_name'] = fullName
    elif shipment and not payload.get('customer_name'):
        payload['customer_name'] = shipment.receiver_name or shipment.sender_name

    escalation = ShipmentEscalation.objects.create(
        organization=request.user.organization,
        shipment=shipment,
        customer=customer,
        escalation_to=escalation_to,
        created_by=request.user,
        **payload
    )

    try:
        from apps.crm.notifications import send_escalation_initial_alert_email
        from apps.accounts.services import dispatch_async
        dispatch_async(send_escalation_initial_alert_email, escalation)
    except Exception as err:
        print(f"[Escalation Alert Email Error] Failed dispatching alert email: {err}")

    return 201, escalation

@shipment_escalations_router.get("/{id}", response=ShipmentEscalationSchema)
@shipment_escalations_router.get("/{id}/", response=ShipmentEscalationSchema)
def get_shipment_escalation(request, id: UUID):
    escalation = ShipmentEscalation.objects.filter(
        id=id, organization=request.user.organization
    ).select_related('shipment', 'customer', 'escalation_to', 'created_by').first()
    if not escalation:
        raise HttpError(404, "Shipment escalation not found.")
    return escalation

@shipment_escalations_router.put("/{id}", response=ShipmentEscalationSchema)
@shipment_escalations_router.put("/{id}/", response=ShipmentEscalationSchema)
def update_shipment_escalation(request, id: UUID, data: ShipmentEscalationCreateSchema):
    escalation = ShipmentEscalation.objects.filter(
        id=id, organization=request.user.organization
    ).first()
    if not escalation:
        raise HttpError(404, "Shipment escalation not found.")

    payload = data.dict(exclude_unset=True)

    def parse_uuid(val):
        if val and str(val).strip():
            try:
                return UUID(str(val).strip())
            except (ValueError, TypeError):
                return None
        return None

    if 'shipment_id' in payload:
        s_id = parse_uuid(payload.pop('shipment_id'))
        escalation.shipment = Shipment.objects.filter(id=s_id, organization=request.user.organization).first() if s_id else None

    if 'customer_id' in payload:
        c_id = parse_uuid(payload.pop('customer_id'))
        escalation.customer = Contact.objects.filter(id=c_id, organization=request.user.organization).first() if c_id else None

    if 'escalation_to_id' in payload:
        u_id = parse_uuid(payload.pop('escalation_to_id'))
        escalation.escalation_to = User.objects.filter(id=u_id, organization=request.user.organization).first() if u_id else None

    if 'date' in payload:
        d = payload.pop('date')
        escalation.date = str(d).strip() if d and str(d).strip() else None

    if 'resolution_date' in payload:
        rd = payload.pop('resolution_date')
        escalation.resolution_date = str(rd).strip() if rd and str(rd).strip() else None

    # Auto-fill resolution date if status changed to RESOLVED or CLOSED and resolution_date is missing
    new_status = payload.get('status')
    if new_status in ['RESOLVED', 'CLOSED'] and not escalation.resolution_date:
        escalation.resolution_date = timezone.localdate()

    for attr, val in payload.items():
        setattr(escalation, attr, val)

    escalation.save()
    return escalation

@shipment_escalations_router.delete("/{id}", response={204: None})
@shipment_escalations_router.delete("/{id}/", response={204: None})
def delete_shipment_escalation(request, id: UUID):
    escalation = ShipmentEscalation.objects.filter(
        id=id, organization=request.user.organization
    ).first()
    if not escalation:
        raise HttpError(404, "Shipment escalation not found.")
    escalation.delete()
    return 204, None

@shipment_escalations_router.post("/process-reminders", response={200: dict})
@shipment_escalations_router.post("/process-reminders/", response={200: dict})
def process_escalation_reminders_endpoint(request):
    from apps.crm.notifications import run_escalation_reminder_job
    result = run_escalation_reminder_job(hours_threshold=6)
    return 200, result


# ----------------- CSR REPORTS API -----------------

@csr_reports_router.get("", response=List[CSRReportSchema])
@csr_reports_router.get("/", response=List[CSRReportSchema])
def list_csr_reports(
    request,
    search: Optional[str] = None,
    report_type: Optional[str] = None,
    staff_id: Optional[UUID] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None
):
    qs = CSRReport.objects.filter(organization=request.user.organization).select_related('staff', 'reported_to')
    if search:
        qs = qs.filter(
            Q(staff__first_name__icontains=search) |
            Q(staff__last_name__icontains=search) |
            Q(reported_to__first_name__icontains=search) |
            Q(reported_to__last_name__icontains=search) |
            Q(shipment_delays_and_reason__icontains=search) |
            Q(biggest_challenge_week__icontains=search) |
            Q(biggest_achievement_week__icontains=search) |
            Q(biggest_challenge_month__icontains=search) |
            Q(biggest_achievement_month__icontains=search)
        )
    if report_type:
        qs = qs.filter(report_type=report_type)
    if staff_id:
        qs = qs.filter(staff_id=staff_id)
    if start_date:
        qs = qs.filter(date__gte=start_date)
    if end_date:
        qs = qs.filter(date__lte=end_date)

    return qs.order_by('-date', '-created_at')


@csr_reports_router.get("/suggested-period", response=dict)
@csr_reports_router.get("/suggested-period/", response=dict)
def get_suggested_period(
    request,
    report_type: str,
    staff_id: Optional[UUID] = None
):
    target_type = report_type.upper()
    end_date = timezone.localdate()

    qs = CSRReport.objects.filter(
        organization=request.user.organization,
        report_type=target_type
    )
    if staff_id:
        qs = qs.filter(staff_id=staff_id)

    last_report = qs.order_by('-date', '-created_at').first()

    if last_report and last_report.date:
        start_date = last_report.date + timedelta(days=1)
    else:
        if target_type == 'WEEKLY':
            earliest_daily = CSRReport.objects.filter(
                organization=request.user.organization,
                report_type='DAILY'
            )
            if staff_id:
                earliest_daily = earliest_daily.filter(staff_id=staff_id)
            earliest = earliest_daily.order_by('date').first()
            if earliest and earliest.date:
                start_date = earliest.date
            else:
                start_date = end_date - timedelta(days=6)
        elif target_type == 'MONTHLY':
            earliest_weekly = CSRReport.objects.filter(
                organization=request.user.organization,
                report_type='WEEKLY'
            )
            if staff_id:
                earliest_weekly = earliest_weekly.filter(staff_id=staff_id)
            earliest = earliest_weekly.order_by('date').first()
            if earliest and earliest.date:
                start_date = earliest.date
            else:
                start_date = end_date.replace(day=1)
        else:
            start_date = end_date

    if start_date > end_date:
        start_date = end_date

    month_name = end_date.strftime("%B %Y")

    return {
        "report_type": target_type,
        "start_date": str(start_date),
        "end_date": str(end_date),
        "month_name": month_name,
        "has_previous_report": bool(last_report and last_report.date),
        "last_report_date": str(last_report.date) if (last_report and last_report.date) else None
    }


@csr_reports_router.get("/aggregate", response=dict)
@csr_reports_router.get("/aggregate/", response=dict)
def aggregate_csr_daily_reports(
    request,
    start_date: str,
    end_date: str,
    report_type: Optional[str] = 'DAILY',
    staff_id: Optional[UUID] = None
):
    target_type = report_type.upper() if report_type else 'DAILY'
    qs = CSRReport.objects.filter(
        organization=request.user.organization,
        report_type=target_type,
        date__range=[start_date, end_date]
    )
    if staff_id:
        qs = qs.filter(staff_id=staff_id)

    aggregated = qs.aggregate(
        total_new_enquiries=Sum('new_enquiries'),
        total_packages_expected=Sum('packages_expected'),
        total_quotation_sent=Sum('quotation_sent'),
        total_shipment_booked=Sum('shipment_booked'),
        total_outstanding_follow_up=Sum('outstanding_follow_up'),
        total_customer_complaint_resolved=Sum('customer_complaint_resolved'),
        total_returning_customers=Sum('returning_customers'),
        total_packages_received=Sum('packages_received'),
        total_customer_converted_paid=Sum('customer_converted_paid'),
        total_follow_up_completed=Sum('follow_up_completed'),
        total_customer_complaint_received=Sum('customer_complaint_received'),
        total_customer_escalated_to_manager=Sum('customer_escalated_to_manager')
    )

    return {
        "new_enquiries": aggregated['total_new_enquiries'] or 0,
        "packages_expected": aggregated['total_packages_expected'] or 0,
        "quotation_sent": aggregated['total_quotation_sent'] or 0,
        "shipment_booked": aggregated['total_shipment_booked'] or 0,
        "outstanding_follow_up": aggregated['total_outstanding_follow_up'] or 0,
        "customer_complaint_resolved": aggregated['total_customer_complaint_resolved'] or 0,
        "returning_customers": aggregated['total_returning_customers'] or 0,
        "packages_received": aggregated['total_packages_received'] or 0,
        "customer_converted_paid": aggregated['total_customer_converted_paid'] or 0,
        "follow_up_completed": aggregated['total_follow_up_completed'] or 0,
        "customer_complaint_received": aggregated['total_customer_complaint_received'] or 0,
        "customer_escalated_to_manager": aggregated['total_customer_escalated_to_manager'] or 0,
        "count_daily_reports": qs.count(),
        "count_reports": qs.count()
    }


@csr_reports_router.post("", response={201: CSRReportSchema})
@csr_reports_router.post("/", response={201: CSRReportSchema})
def create_csr_report(request, data: CSRReportCreateSchema):
    payload = data.dict(exclude_unset=True)

    def parse_uuid(val):
        if val and str(val).strip():
            try:
                return UUID(str(val).strip())
            except (ValueError, TypeError):
                return None
        return None

    staff_id = parse_uuid(payload.pop('staff_id', None))
    reported_to_id = parse_uuid(payload.pop('reported_to_id', None))

    date_val = payload.pop('date', None)
    if date_val and str(date_val).strip():
        payload['date'] = str(date_val).strip()
    else:
        payload['date'] = timezone.localdate()

    staff = User.objects.filter(id=staff_id, organization=request.user.organization).first() if staff_id else request.user
    reported_to = User.objects.filter(id=reported_to_id, organization=request.user.organization).first() if reported_to_id else None

    # Auto generate month_name if missing
    if not payload.get('month_name') and payload.get('date'):
        try:
            d_obj = datetime.strptime(str(payload['date']), '%Y-%m-%d').date() if isinstance(payload['date'], str) else payload['date']
            payload['month_name'] = d_obj.strftime("%B %Y")
        except Exception:
            payload['month_name'] = timezone.localdate().strftime("%B %Y")

    report = CSRReport.objects.create(
        organization=request.user.organization,
        staff=staff,
        reported_to=reported_to,
        **payload
    )
    return 201, report



@csr_reports_router.get("/{id}", response=CSRReportSchema)
@csr_reports_router.get("/{id}/", response=CSRReportSchema)
def get_csr_report(request, id: UUID):
    report = CSRReport.objects.filter(
        id=id, organization=request.user.organization
    ).select_related('staff', 'reported_to').first()
    if not report:
        raise HttpError(404, "CSR report not found.")
    return report


@csr_reports_router.put("/{id}", response=CSRReportSchema)
@csr_reports_router.put("/{id}/", response=CSRReportSchema)
def update_csr_report(request, id: UUID, data: CSRReportCreateSchema):
    report = CSRReport.objects.filter(
        id=id, organization=request.user.organization
    ).first()
    if not report:
        raise HttpError(404, "CSR report not found.")

    payload = data.dict(exclude_unset=True)

    def parse_uuid(val):
        if val and str(val).strip():
            try:
                return UUID(str(val).strip())
            except (ValueError, TypeError):
                return None
        return None

    if 'staff_id' in payload:
        s_id = parse_uuid(payload.pop('staff_id'))
        report.staff = User.objects.filter(id=s_id, organization=request.user.organization).first() if s_id else None

    if 'reported_to_id' in payload:
        r_id = parse_uuid(payload.pop('reported_to_id'))
        report.reported_to = User.objects.filter(id=r_id, organization=request.user.organization).first() if r_id else None

    if 'date' in payload:
        d = payload.pop('date')
        report.date = str(d).strip() if d and str(d).strip() else None

    for attr, val in payload.items():
        setattr(report, attr, val)

    report.save()
    return report


@csr_reports_router.delete("/{id}", response={204: None})
@csr_reports_router.delete("/{id}/", response={204: None})
def delete_csr_report(request, id: UUID):
    report = CSRReport.objects.filter(
        id=id, organization=request.user.organization
    ).first()
    if not report:
        raise HttpError(404, "CSR report not found.")
    report.delete()
    return 204, None


# ----------------- PERFORMANCE SCORECARDS API -----------------

@performance_scorecards_router.get("", response=List[PerformanceScorecardSchema])
@performance_scorecards_router.get("/", response=List[PerformanceScorecardSchema])
def list_performance_scorecards(
    request,
    employee_id: Optional[UUID] = None,
    scorecard_type: Optional[str] = None,
    search: Optional[str] = None,
    ordering: str = '-created_at'
):
    if request.user.organization:
        qs = PerformanceScorecard.objects.filter(
            organization=request.user.organization
        ).select_related('employee', 'evaluator')
    else:
        qs = PerformanceScorecard.objects.all().select_related('employee', 'evaluator')

    if request.user.role not in [User.ADMIN, User.MANAGER]:
        qs = qs.filter(employee=request.user)
    elif employee_id:
        qs = qs.filter(employee_id=employee_id)

    if scorecard_type:
        qs = qs.filter(scorecard_type=scorecard_type)

    if search:
        qs = qs.filter(
            Q(period_label__icontains=search) |
            Q(employee__first_name__icontains=search) |
            Q(employee__last_name__icontains=search) |
            Q(evaluator__first_name__icontains=search) |
            Q(evaluator__last_name__icontains=search)
        )

    allowed_orderings = ['created_at', '-created_at', 'date', '-date', 'total_score', '-total_score']
    if ordering in allowed_orderings:
        qs = qs.order_by(ordering)
    else:
        qs = qs.order_by('-created_at')

    return list(qs)


@performance_scorecards_router.post("", response={201: PerformanceScorecardSchema})
@performance_scorecards_router.post("/", response={201: PerformanceScorecardSchema})
def create_performance_scorecard(request, data: PerformanceScorecardCreateSchema):
    if request.user.role not in [User.ADMIN, User.MANAGER]:
        raise HttpError(403, "Permission Denied: Only Managers and Admins can create performance scorecards.")

    payload = data.dict(exclude_unset=True)

    def parse_uuid(val):
        if val and str(val).strip():
            try:
                return UUID(str(val).strip())
            except (ValueError, TypeError):
                return None
        return None

    employee_id = parse_uuid(payload.pop('employee_id', None))
    evaluator_id = parse_uuid(payload.pop('evaluator_id', None))

    employee = User.objects.filter(id=employee_id, organization=request.user.organization).first() if employee_id else None
    evaluator = User.objects.filter(id=evaluator_id, organization=request.user.organization).first() if evaluator_id else request.user

    date_val = payload.pop('date', None)
    if date_val and str(date_val).strip():
        payload['date'] = str(date_val).strip()
    else:
        payload['date'] = timezone.localdate()

    sig_date = payload.pop('evaluator_signature_date', None)
    if sig_date and str(sig_date).strip():
        payload['evaluator_signature_date'] = str(sig_date).strip()

    scorecard = PerformanceScorecard.objects.create(
        organization=request.user.organization,
        employee=employee,
        evaluator=evaluator,
        **payload
    )
    return 201, scorecard


@performance_scorecards_router.get("/{id}", response=PerformanceScorecardSchema)
@performance_scorecards_router.get("/{id}/", response=PerformanceScorecardSchema)
def get_performance_scorecard(request, id: UUID):
    scorecard = PerformanceScorecard.objects.filter(
        id=id, organization=request.user.organization
    ).select_related('employee', 'evaluator').first()
    if not scorecard:
        raise HttpError(404, "Performance scorecard not found.")

    if request.user.role not in [User.ADMIN, User.MANAGER] and scorecard.employee_id != request.user.id:
        raise HttpError(403, "Permission Denied: You cannot view this scorecard.")

    return scorecard


@performance_scorecards_router.put("/{id}", response=PerformanceScorecardSchema)
@performance_scorecards_router.put("/{id}/", response=PerformanceScorecardSchema)
def update_performance_scorecard(request, id: UUID, data: PerformanceScorecardCreateSchema):
    if request.user.role not in [User.ADMIN, User.MANAGER]:
        raise HttpError(403, "Permission Denied: Only Managers and Admins can update performance scorecards.")

    scorecard = PerformanceScorecard.objects.filter(
        id=id, organization=request.user.organization
    ).first()
    if not scorecard:
        raise HttpError(404, "Performance scorecard not found.")

    payload = data.dict(exclude_unset=True)

    def parse_uuid(val):
        if val and str(val).strip():
            try:
                return UUID(str(val).strip())
            except (ValueError, TypeError):
                return None
        return None

    if 'employee_id' in payload:
        emp_id = parse_uuid(payload.pop('employee_id'))
        scorecard.employee = User.objects.filter(id=emp_id, organization=request.user.organization).first() if emp_id else None

    if 'evaluator_id' in payload:
        ev_id = parse_uuid(payload.pop('evaluator_id'))
        scorecard.evaluator = User.objects.filter(id=ev_id, organization=request.user.organization).first() if ev_id else None

    if 'date' in payload:
        d = payload.pop('date')
        scorecard.date = str(d).strip() if d and str(d).strip() else None

    if 'evaluator_signature_date' in payload:
        sd = payload.pop('evaluator_signature_date')
        scorecard.evaluator_signature_date = str(sd).strip() if sd and str(sd).strip() else None

    for attr, val in payload.items():
        setattr(scorecard, attr, val)

    scorecard.save()
    return scorecard


@performance_scorecards_router.delete("/{id}", response={204: None})
@performance_scorecards_router.delete("/{id}/", response={204: None})
def delete_performance_scorecard(request, id: UUID):
    if request.user.role not in [User.ADMIN, User.MANAGER]:
        raise HttpError(403, "Permission Denied: Only Managers and Admins can delete performance scorecards.")

    scorecard = PerformanceScorecard.objects.filter(
        id=id, organization=request.user.organization
    ).first()
    if not scorecard:
        raise HttpError(404, "Performance scorecard not found.")

    scorecard.delete()
    return 204, None


# ----------------- PUBLIC SHIPMENT TRACKING API -----------------
import time
_TRACKING_RATE_LIMIT_BUCKETS = {}

def _check_tracking_rate_limit(request, max_requests=30, window_seconds=60):
    ip = request.META.get('HTTP_X_FORWARDED_FOR', request.META.get('REMOTE_ADDR', '127.0.0.1'))
    if ip and ',' in ip:
        ip = ip.split(',')[0].strip()
    
    now = time.time()
    history = _TRACKING_RATE_LIMIT_BUCKETS.get(ip, [])
    history = [t for t in history if now - t < window_seconds]
    
    if len(history) >= max_requests:
        raise HttpError(429, "Rate limit exceeded. Please try again in a minute.")
    
    history.append(now)
    _TRACKING_RATE_LIMIT_BUCKETS[ip] = history


def _build_public_tracking_response(shipment, queried_inv: str):
    try:
        return _build_public_tracking_response_inner(shipment, queried_inv)
    except Exception as exc:
        import traceback
        print(f"[Tracking API Error] Failed to build tracking response for '{queried_inv}': {exc}")
        traceback.print_exc()
        raise HttpError(500, f"Unable to retrieve tracking data. Please try again later.")


def _build_public_tracking_response_inner(shipment, queried_inv: str):
    inv_no = getattr(shipment, 'invoice_number', None) or getattr(shipment, 'tracking_id', None) or queried_inv
    if not inv_no:
        inv_no = queried_inv

    # Status mapping
    s_status = str(getattr(shipment, 'shipment_status', None) or 'PENDING').upper()
    is_rec = bool(getattr(shipment, 'is_received_by_customer', False))
    if is_rec or s_status == 'DELIVERED':
        current_status = 'DELIVERED'
    elif s_status == 'IN_TRANSIT':
        current_status = 'IN_TRANSIT'
    elif s_status == 'CUSTOMS_HOLD':
        current_status = 'ON_HOLD'
    elif s_status == 'PENDING':
        current_status = 'RECEIVED_AT_HUB'
    else:
        current_status = 'ORDER_CREATED'

    # Extract origin & destination cities safely
    def parse_city(addr, default_val):
        try:
            if not addr:
                return default_val
            lines = [line.strip() for line in str(addr).split('\n') if line.strip()]
            if not lines:
                return default_val
            if len(lines) >= 2:
                last = lines[-1]
                second_last = lines[-2]
                return last if ',' in last else f"{second_last}, {last}"
            return lines[0]
        except Exception:
            return default_val

    origin_city = parse_city(getattr(shipment, 'sender_address', None), 'London, UK')
    dest_city = parse_city(getattr(shipment, 'receiver_address', None), 'Lagos, Nigeria')

    # --- Date parsing logic (robust for date / datetime / str / None) ---
    # Unsaved proxy shipments (built from Invoice) use private override attrs.
    now_tz = timezone.now()

    created_dt = getattr(shipment, '_created_at_override', None) or getattr(shipment, 'created_at', None)
    if not created_dt:
        created_dt = now_tz
    elif isinstance(created_dt, str):
        try:
            created_dt = datetime.fromisoformat(created_dt)
        except Exception:
            created_dt = now_tz

    # Make created_dt timezone-aware if not already
    if hasattr(created_dt, 'tzinfo') and created_dt.tzinfo is None:
        created_dt = created_dt.replace(tzinfo=dt_timezone.utc)

    raw_date = getattr(shipment, 'shipment_date', None) or getattr(shipment, 'date', None)
    if isinstance(raw_date, datetime):
        scheduled_date = raw_date.date()
    elif isinstance(raw_date, date):
        scheduled_date = raw_date
    elif isinstance(raw_date, str) and raw_date.strip():
        try:
            scheduled_date = datetime.strptime(raw_date.strip()[:10], '%Y-%m-%d').date()
        except Exception:
            scheduled_date = created_dt.date() if hasattr(created_dt, 'date') else timezone.localdate()
    else:
        scheduled_date = created_dt.date() if hasattr(created_dt, 'date') else timezone.localdate()

    # Calculate estimated delivery date
    is_sea = (str(getattr(shipment, 'shipping_type', '') or '').upper() == 'SEA')
    est_days = 28 if is_sea else 7
    est_delivery_date = scheduled_date + timedelta(days=est_days)

    # --- Build timeline events ---
    events = []

    # Event 1: Order Created — use actual creation timestamp
    created_iso = created_dt.isoformat() if hasattr(created_dt, 'isoformat') else str(created_dt)
    events.append({
        "status": "ORDER_CREATED",
        "timestamp": created_iso,
        "location": origin_city,
        "description": "Shipment booking created and invoice generated."
    })

    # Event 2: Received at Hub — use scheduled date at 08:00 UTC (after ORDER_CREATED)
    hub_naive = datetime(scheduled_date.year, scheduled_date.month, scheduled_date.day, 8, 0, 0)
    hub_dt = hub_naive.replace(tzinfo=dt_timezone.utc)
    # Ensure hub_dt is after created_dt
    if hub_dt <= created_dt:
        hub_dt = created_dt + timedelta(hours=2)
    events.append({
        "status": "RECEIVED_AT_HUB",
        "timestamp": hub_dt.isoformat(),
        "location": origin_city,
        "description": "Package received and sorted at originating distribution center."
    })

    # Event 3: In Transit
    if current_status in ['IN_TRANSIT', 'ON_HOLD', 'OUT_FOR_DELIVERY', 'DELIVERED']:
        transit_dt = hub_dt + timedelta(days=1)
        events.append({
            "status": "IN_TRANSIT",
            "timestamp": transit_dt.isoformat(),
            "location": "International Transit Hub",
            "description": f"Shipment dispatched via {'Sea Freight' if is_sea else 'Air Freight'}."
        })

    # Event 4 / 5: Hold or Delivered
    upd_dt = getattr(shipment, '_updated_at_override', None) or getattr(shipment, 'updated_at', None) or now_tz
    if hasattr(upd_dt, 'tzinfo') and upd_dt.tzinfo is None:
        upd_dt = upd_dt.replace(tzinfo=dt_timezone.utc)
    upd_iso = upd_dt.isoformat() if hasattr(upd_dt, 'isoformat') else str(upd_dt)

    if current_status == 'ON_HOLD':
        events.append({
            "status": "ON_HOLD",
            "timestamp": upd_iso,
            "location": dest_city,
            "description": "Shipment placed on temporary hold for customs verification."
        })

    if current_status == 'DELIVERED':
        events.append({
            "status": "DELIVERED",
            "timestamp": upd_iso,
            "location": dest_city,
            "description": "Package successfully delivered to recipient."
        })

    # Sort chronologically
    events.sort(key=lambda e: str(e['timestamp']))

    rec_name = str(getattr(shipment, 'receiver_name', None) or "Recipient")

    return {
        "invoiceNumber": str(inv_no),
        "status": current_status,
        "originCity": str(origin_city),
        "destinationCity": str(dest_city),
        "receiverName": rec_name,
        "scheduledShipmentDate": scheduled_date.isoformat(),
        "estimatedDeliveryDate": est_delivery_date.isoformat(),
        "timelineEvents": events,
        "statusHistory": list(events)
    }


def _resolve_shipment_by_invoice(invoice_str: str):
    raw_inv = (invoice_str or '').strip()
    if not raw_inv:
        raise HttpError(404, "No shipment found with this invoice number.")

    clean_inv = raw_inv.upper()
    variant_hyphen = clean_inv.replace('/', '-')
    variant_slash = clean_inv.replace('-', '/')

    def build_q(term):
        return (
            Q(invoice_number__iexact=term) |
            Q(tracking_id__iexact=term) |
            Q(dpd_tracking_number__iexact=term) |
            Q(payment_reference_number__iexact=term) |
            Q(invoice_number__icontains=term) |
            Q(tracking_id__icontains=term)
        )

    # 1. Primary Shipment Lookup with string variants
    shipment = Shipment.objects.filter(
        build_q(clean_inv) | build_q(variant_hyphen) | build_q(variant_slash)
    ).select_related('organization', 'sender', 'receiver').first()

    # 2. Invoice Model Fallback
    if not shipment:
        inv = Invoice.objects.filter(
            Q(invoice_number__iexact=clean_inv) |
            Q(invoice_number__iexact=variant_hyphen) |
            Q(invoice_number__iexact=variant_slash) |
            Q(expected_parcel_no__iexact=clean_inv) |
            Q(expected_parcel_no__iexact=variant_hyphen) |
            Q(invoice_number__icontains=clean_inv)
        ).select_related('organization', 'contact').first()

        if inv:
            shipment = Shipment.objects.filter(
                Q(invoice_number__iexact=inv.invoice_number) |
                Q(tracking_id__iexact=inv.expected_parcel_no) |
                Q(invoice_number__iexact=inv.expected_parcel_no)
            ).select_related('organization', 'sender', 'receiver').first()

            if not shipment:
                rec_name = inv.receiver_name or (
                    f"{inv.contact.first_name} {inv.contact.last_name}".strip() if inv.contact else "Recipient"
                )
                # Build a lightweight unsaved Shipment proxy from invoice data.
                # Do NOT set created_at/updated_at — they are auto fields and
                # cannot be assigned on unsaved instances; _build_public_tracking_response
                # reads them via getattr with a safe fallback to timezone.now().
                shipment = Shipment(
                    organization=inv.organization,
                    invoice_number=inv.invoice_number,
                    tracking_id=inv.expected_parcel_no or inv.invoice_number,
                    receiver_name=rec_name,
                    receiver_phone=inv.receiver_tel,
                    receiver_address=inv.receiver_address,
                    shipment_status='DELIVERED' if inv.status == Invoice.PAID else 'PENDING',
                    shipment_date=inv.issue_date
                )
                # Attach timestamps manually as plain attributes so the builder can read them
                shipment._created_at_override = inv.created_at or timezone.now()
                shipment._updated_at_override = inv.updated_at or timezone.now()

    # 3. Fallback: Search by Receiver Phone or Name
    if not shipment and len(clean_inv) >= 3:
        shipment = Shipment.objects.filter(
            Q(receiver_phone__icontains=clean_inv) |
            Q(receiver_name__icontains=clean_inv)
        ).select_related('organization', 'sender', 'receiver').first()

    if not shipment:
        raise HttpError(404, f"No shipment found matching '{raw_inv}'.")

    return shipment


@tracking_router.get("/{invoice_number}", response=PublicTrackingResponseSchema)
@tracking_router.get("/{invoice_number}/", response=PublicTrackingResponseSchema)
def get_public_tracking_by_path(request, invoice_number: str):
    _check_tracking_rate_limit(request)
    try:
        shipment = _resolve_shipment_by_invoice(invoice_number)
        return _build_public_tracking_response(shipment, invoice_number)
    except HttpError:
        raise
    except Exception as exc:
        import traceback
        print(f"[Tracking API] Unexpected error for path '{invoice_number}': {exc}")
        traceback.print_exc()
        raise HttpError(500, "An unexpected error occurred. Please try again later.")


@tracking_router.get("", response=PublicTrackingResponseSchema)
@tracking_router.get("/", response=PublicTrackingResponseSchema)
def get_public_tracking_by_query(request, invoice: Optional[str] = None, invoiceNumber: Optional[str] = None, code: Optional[str] = None):
    _check_tracking_rate_limit(request)
    inv_str = (invoice or invoiceNumber or code or '').strip()
    if not inv_str:
        raise HttpError(404, "Please provide an invoice number or tracking ID.")
    try:
        shipment = _resolve_shipment_by_invoice(inv_str)
        return _build_public_tracking_response(shipment, inv_str)
    except HttpError:
        raise
    except Exception as exc:
        import traceback
        print(f"[Tracking API] Unexpected error for '{inv_str}': {exc}")
        traceback.print_exc()
        raise HttpError(500, "An unexpected error occurred. Please try again later.")







