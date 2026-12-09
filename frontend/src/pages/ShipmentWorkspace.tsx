import { useState, useEffect, useMemo, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/api/client'
import type { Shipment, Invoice, Contact, User, ShipmentEscalation, EscalationType, EscalationPriority, EscalationStatus, LogisticsItem, LogisticsService } from '@/types/crm'
import { MintanaInvoiceReceiptModal } from '../components/MintanaInvoiceReceiptModal'
import { ShipmentThermalLabelModal } from '../components/ShipmentThermalLabelModal'
import ContactSearchCombobox from '../components/ContactSearchCombobox'
import DeleteConfirmDialog from '../components/DeleteConfirmDialog'
import {
  useLegacyTable as useReactTable,
  getCoreRowModel
} from '@tanstack/react-table/legacy'
import { flexRender } from '@tanstack/react-table'
import {
  Search,
  Plus,
  ChevronLeft,
  ChevronRight,
  X,
  Mail,
  Phone,
  MapPin,
  AlertCircle,
  Truck,
  Package,
  DollarSign,
  Coins,
  User as UserIcon,
  Calendar,
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Handshake,
  Tag,
  AlertOctagon,
  ShieldAlert,
  MessageSquare,
  UserCheck,
  Trash2,
  Edit3,
  ExternalLink,
  RefreshCw,
  Check,
  Plane,
  Anchor,
  Percent,
  Download,
  CreditCard,
  Sliders,
  Printer
} from 'lucide-react'

interface ShipmentWorkspaceProps {
  initialTab?: 'shipments' | 'escalations';
}

export default function ShipmentWorkspace({ initialTab }: ShipmentWorkspaceProps = {}) {
  const queryClient = useQueryClient()
  
  // Primary Workspace Tab
  const [workspaceTab, setWorkspaceTab] = useState<'shipments' | 'escalations'>(initialTab || 'shipments')

  useEffect(() => {
    if (initialTab) {
      setWorkspaceTab(initialTab)
    }
  }, [initialTab])

  // Search & Filters for Shipments
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [paymentFilter, setPaymentFilter] = useState('')

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm.trim())
    }, 250)
    return () => clearTimeout(handler)
  }, [searchTerm])
  
  // Search & Filters for Escalations
  const [escalationSearchTerm, setEscalationSearchTerm] = useState('')
  const [debouncedEscalationSearchTerm, setDebouncedEscalationSearchTerm] = useState('')
  const [escalationTypeFilter, setEscalationTypeFilter] = useState('')
  const [escalationPriorityFilter, setEscalationPriorityFilter] = useState('')
  const [escalationStatusFilter, setEscalationStatusFilter] = useState('')

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedEscalationSearchTerm(escalationSearchTerm.trim())
    }, 250)
    return () => clearTimeout(handler)
  }, [escalationSearchTerm])
  
  // Modal & Drawer State
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'shipment' | 'package'>('shipment')
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null)
  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(false)

  // Escalation Modal & Drawer State
  const [isEscalationModalOpen, setIsEscalationModalOpen] = useState(false)
  const [selectedEscalation, setSelectedEscalation] = useState<ShipmentEscalation | null>(null)
  const [isEscalationDrawerOpen, setIsEscalationDrawerOpen] = useState(false)

  // Invoice Preview Modal State
  const [selectedInvoiceForModal, setSelectedInvoiceForModal] = useState<Invoice | null>(null)
  const [isInvoiceReceiptModalOpen, setIsInvoiceReceiptModalOpen] = useState(false)
  const [autoPrintInvoiceModal, setAutoPrintInvoiceModal] = useState(false)

  const shipmentToInvoice = (shipment: Shipment): Invoice => {
    const isGbp = shipment.currency === 'GBP'
    const rate = orgExchangeRate > 0 ? orgExchangeRate : 2000
    const rawRate = Number(shipment.conversion_rate)
    const conversionRate = (!isNaN(rawRate) && rawRate > 1) ? rawRate : rate

    const extraChargesVal = Number(shipment.extra_charges) || 0
    let extraNgn = 0
    let extraGbp = 0
    if (extraChargesVal > 0) {
      if (isGbp) {
        extraGbp = Math.round(extraChargesVal * 100) / 100
        extraNgn = Math.round(extraChargesVal * conversionRate * 100) / 100
      } else {
        extraNgn = Math.round(extraChargesVal * 100) / 100
        extraGbp = conversionRate > 0 ? Math.round((extraChargesVal / conversionRate) * 100) / 100 : 0
      }
    }

    const weightVal = Number(shipment.weight_kg) || 0
    let perKgGbp = 3.90
    let perKgNgn = Math.round(3.90 * conversionRate * 100) / 100

    if (shipment.per_kg_price !== undefined && shipment.per_kg_price !== null && Number(shipment.per_kg_price) > 0) {
      const rawPerKg = Number(shipment.per_kg_price)
      if (shipment.per_kg_currency === 'NGN') {
        perKgNgn = Math.round(rawPerKg * 100) / 100
        perKgGbp = conversionRate > 0 ? Math.round((rawPerKg / conversionRate) * 100) / 100 : 0
      } else {
        perKgGbp = Math.round(rawPerKg * 100) / 100
        perKgNgn = Math.round(rawPerKg * conversionRate * 100) / 100
      }
    } else {
      let baseRate = 3.90
      if (shipment.is_promo && Number(meData?.organization?.promo_rate) > 0) {
        baseRate = Number(meData?.organization?.promo_rate)
      } else if (shipment.shipping_type === 'SEA' && Number(meData?.organization?.sea_shipping_rate) > 0) {
        baseRate = Number(meData?.organization?.sea_shipping_rate)
      } else if ((shipment.partner?.id || shipment.partner_name) && Number(meData?.organization?.partner_per_kg_price) > 0) {
        baseRate = Number(meData?.organization?.partner_per_kg_price)
      } else if (Number(meData?.organization?.per_kg_price) > 0) {
        baseRate = Number(meData?.organization?.per_kg_price)
      }
      perKgGbp = Math.round(baseRate * 100) / 100
      perKgNgn = Math.round(baseRate * conversionRate * 100) / 100
    }

    const stdBasePerKg = Number(meData?.organization?.per_kg_price) || 3.90
    const stdPerKgGbp = Math.round(stdBasePerKg * 100) / 100
    const stdPerKgNgn = Math.round(stdBasePerKg * conversionRate * 100) / 100

    const itemsGbp = Math.round(weightVal * perKgGbp * 100) / 100
    const itemsNgn = Math.round(weightVal * perKgNgn * 100) / 100
    const stdItemsGbp = Math.round(weightVal * stdPerKgGbp * 100) / 100
    const stdItemsNgn = Math.round(weightVal * stdPerKgNgn * 100) / 100

    const isPromo = Boolean(shipment.is_promo)
    const parcels = Number(shipment.number_of_carton) || 1
    const doorstepRateGbp = Number(meData?.organization?.doorstep_rate) > 0 ? Number(meData?.organization?.doorstep_rate) : 15
    const stdDsGbp = shipment.has_doorstep_delivery ? Math.round(parcels * doorstepRateGbp * 100) / 100 : 0
    const stdDsNgn = Math.round(stdDsGbp * conversionRate * 100) / 100

    let dsGbp = 0
    let dsNgn = 0
    if (shipment.has_doorstep_delivery) {
      if (shipment.promo_doorstep_fee !== undefined && shipment.promo_doorstep_fee !== null && String(shipment.promo_doorstep_fee) !== '') {
        const rawDs = Number(shipment.promo_doorstep_fee) || 0
        dsGbp = Math.round(parcels * rawDs * 100) / 100
        dsNgn = Math.round(dsGbp * conversionRate * 100) / 100
      } else {
        dsGbp = stdDsGbp
        dsNgn = stdDsNgn
      }
    }

    const parcelRateNgn = Number(meData?.organization?.parcel_rate) > 0 ? Number(meData?.organization?.parcel_rate) : 3000
    const stdPkgNgn = (shipment.has_packaging && parcelRateNgn > 0) ? Math.round(parcels * parcelRateNgn * 100) / 100 : 0
    const stdPkgGbp = conversionRate > 0 ? Math.round((stdPkgNgn / conversionRate) * 100) / 100 : 0

    let pkgNgn = 0
    let pkgGbp = 0
    if (shipment.has_packaging) {
      if (shipment.promo_packaging_fee !== undefined && shipment.promo_packaging_fee !== null && String(shipment.promo_packaging_fee) !== '') {
        const rawPkg = Number(shipment.promo_packaging_fee) || 0
        pkgNgn = Math.round(parcels * rawPkg * 100) / 100
        pkgGbp = conversionRate > 0 ? Math.round((pkgNgn / conversionRate) * 100) / 100 : 0
      } else {
        pkgNgn = stdPkgNgn
        pkgGbp = stdPkgGbp
      }
    }

    const services: LogisticsService[] = []
    let serviceSn = 1

    if (shipment.has_packaging) {
      const pkgService: LogisticsService = { sn: serviceSn++, service_name: 'Packaging', price_ngn: pkgNgn, price_gbp: pkgGbp }
      if (isPromo && stdPkgNgn > pkgNgn) {
        pkgService.original_price_ngn = stdPkgNgn
        pkgService.original_price_gbp = stdPkgGbp
      }
      services.push(pkgService)
    }

    if (shipment.has_doorstep_delivery) {
      const dsService: LogisticsService = { sn: serviceSn++, service_name: 'Doorstep Delivery', price_ngn: dsNgn, price_gbp: dsGbp }
      if (isPromo && stdDsNgn > dsNgn) {
        dsService.original_price_ngn = stdDsNgn
        dsService.original_price_gbp = stdDsGbp
      }
      services.push(dsService)
    }

    if (extraChargesVal > 0) {
      services.push({
        sn: serviceSn++,
        service_name: 'Extra Charges',
        price_ngn: extraNgn,
        price_gbp: extraGbp
      })
    }

    const itemNature = shipment.item_received || shipment.items_shipped || 'CARGO / PARCEL'

    const itemObj: LogisticsItem = {
      dos: shipment.shipment_date || shipment.date || new Date().toISOString().split('T')[0],
      nature_of_item: itemNature.toUpperCase(),
      weight_kg: weightVal,
      rate_per_kg_gbp: perKgGbp,
      rate_per_kg_ngn: perKgNgn,
      unit_price_gbp: perKgGbp,
      unit_price_ngn: perKgNgn,
      price_gbp: perKgGbp,
      price_ngn: perKgNgn,
      total_gbp: itemsGbp,
      total_ngn: itemsNgn
    }
    if (isPromo && stdItemsNgn > itemsNgn) {
      itemObj.original_price_ngn = stdItemsNgn
      itemObj.original_price_gbp = stdItemsGbp
    }

    const subtotalNgn = Math.round((itemsNgn + pkgNgn + dsNgn + extraNgn) * 100) / 100
    const subtotalGbp = Math.round((itemsGbp + pkgGbp + dsGbp + extraGbp) * 100) / 100

    const discountPct = Number(shipment.discount_percentage) || 0
    let totalNgn = subtotalNgn
    let totalGbp = subtotalGbp
    if (discountPct > 0) {
      const discountNgn = Math.round(subtotalNgn * (discountPct / 100) * 100) / 100
      const discountGbp = Math.round(subtotalGbp * (discountPct / 100) * 100) / 100
      totalNgn = Math.max(0, Math.round((subtotalNgn - discountNgn) * 100) / 100)
      totalGbp = Math.max(0, Math.round((subtotalGbp - discountGbp) * 100) / 100)
    }

    const stdTotalNgn = Math.round((stdItemsNgn + stdPkgNgn + stdDsNgn) * 100) / 100
    const stdTotalGbp = Math.round((stdItemsGbp + stdPkgGbp + stdDsGbp) * 100) / 100

    return {
      id: shipment.id || 'temp-id',
      invoice_number: shipment.invoice_number || shipment.tracking_id || 'MINT-0001',
      issue_date: shipment.shipment_date || shipment.date || new Date().toISOString().split('T')[0],
      due_date: shipment.date || null,
      status: shipment.payment_status === 'PAID' ? 'PAID' : 'DRAFT',
      receiver_name: shipment.receiver_name || shipment.sender_name || 'Valued Client',
      receiver_tel: shipment.receiver_phone || shipment.sender_phone || 'N/A',
      receiver_email: shipment.receiver_email || shipment.sender_email || 'N/A',
      receiver_address: shipment.receiver_address || shipment.sender_address || 'N/A',
      total_value_items: Number(shipment.value) || 0,
      expected_parcel_no: String(shipment.number_of_carton || 1),
      parcel_handler: shipment.recorded_by
        ? ([shipment.recorded_by.first_name, shipment.recorded_by.last_name].filter(Boolean).join(' ') || shipment.recorded_by.email || '')
        : (shipment.packager || ''),
      items: [itemObj],
      services: services,
      total_ngn: totalNgn,
      total_gbp: totalGbp,
      original_total_ngn: (isPromo && stdTotalNgn > totalNgn) ? stdTotalNgn : undefined,
      original_total_gbp: (isPromo && stdTotalGbp > totalGbp) ? stdTotalGbp : undefined,
      is_promo: isPromo,
      amount_paid: shipment.payment_status === 'PAID' ? totalNgn : 0,
      currency: shipment.currency || 'NGN',
      sla_terms_url: 'https://www.mintana.co.uk/terms-and-conditions',
      video_link: shipment.video_link || undefined,
      manifest: shipment.manifest,
      notes: shipment.note || '',
      created_at: shipment.created_at || new Date().toISOString(),
      updated_at: shipment.updated_at || new Date().toISOString()
    }
  }

  const handleViewShipmentInvoice = async (shipment: Shipment, autoPrint: boolean = false) => {
    if (!shipment.invoice_number && !shipment.tracking_id) return
    try {
      const searchTarget = shipment.invoice_number || shipment.tracking_id || ''
      const invRes = await apiClient.get<any>(`/invoices/?search=${encodeURIComponent(searchTarget)}`)
      const items = invRes.data?.items || (Array.isArray(invRes.data) ? invRes.data : [])
      let matched = items.find((i: any) => i.invoice_number === shipment.invoice_number)
      if (!matched) {
        matched = shipmentToInvoice(shipment)
      } else {
        const synthesized = shipmentToInvoice(shipment)
        matched.items = (matched.items || []).map((item: LogisticsItem, idx: number) => {
          const synthItem = synthesized.items?.[idx] || synthesized.items?.[0]
          return {
            ...item,
            rate_per_kg_gbp: synthItem?.rate_per_kg_gbp ?? item.rate_per_kg_gbp,
            rate_per_kg_ngn: synthItem?.rate_per_kg_ngn ?? item.rate_per_kg_ngn,
            unit_price_gbp: synthItem?.unit_price_gbp ?? item.unit_price_gbp,
            unit_price_ngn: synthItem?.unit_price_ngn ?? item.unit_price_ngn,
            price_gbp: synthItem?.price_gbp ?? item.price_gbp,
            price_ngn: synthItem?.price_ngn ?? item.price_ngn,
            total_gbp: synthItem?.total_gbp ?? item.total_gbp,
            total_ngn: synthItem?.total_ngn ?? item.total_ngn,
          }
        })
      }
      setSelectedInvoiceForModal(matched)
      setAutoPrintInvoiceModal(autoPrint)
      setIsInvoiceReceiptModalOpen(true)
    } catch (err) {
      console.error("Failed to fetch invoice for shipment, using synthesized fallback:", err)
      setSelectedInvoiceForModal(shipmentToInvoice(shipment))
      setAutoPrintInvoiceModal(autoPrint)
      setIsInvoiceReceiptModalOpen(true)
    }
  }


  // Form State
  const [formData, setFormData] = useState({
    sender_name: '',
    sender_id: '',
    sender_phone: '',
    sender_email: '',
    sender_address: '',
    receiver_name: '',
    receiver_id: '',
    receiver_phone: '',
    receiver_email: '',
    receiver_address: '',
    date: new Date().toISOString().split('T')[0],
    shipment_date: new Date().toISOString().split('T')[0],
    shipment_status: 'PENDING',
    payment_status: 'UNPAID',
    shipping_type: 'AIR',
    currency: 'NGN',
    conversion_rate: '1.0000',
    amount: '',
    discount_percentage: '',
    invoice_number: '',
    number_of_carton: '1',
    packager: '',
    partner_id: '',
    partner_name: '',
    // Package Details
    item_received: '',
    items_shipped: '',
    items_recieved: '',
    weight_kg: '',
    tracking_id: '',
    dpd_tracking_number: '',
    payment_reference_number: '',
    value: '',
    note: '',
    recorded_by_id: '',
    is_promo: false,
    promo_packaging_fee: '',
    promo_doorstep_fee: '',
    per_kg_price: '',
    per_kg_currency: 'GBP',
    extra_charges: '',
    video_link: ''
  })
  const [formError, setFormError] = useState('')
  const [amountNgn, setAmountNgn] = useState('')
  const [amountGbp, setAmountGbp] = useState('')

  // Fetch Organization Exchange Rate for Auto Currency Conversion
  const { data: meData } = useQuery<User>({
    queryKey: ['shipment-me-org'],
    queryFn: async () => {
      const response = await apiClient.get<User>('/accounts/me')
      return response.data
    }
  })
  const orgExchangeRate = Number(meData?.organization?.gbp_to_ngn_rate) || 2000
  const orgParcelRate = Number(meData?.organization?.parcel_rate) > 0 ? Number(meData?.organization?.parcel_rate) : 3000
  const orgDoorstepRate = Number(meData?.organization?.doorstep_rate) > 0 ? Number(meData?.organization?.doorstep_rate) : 15
  const orgPerKgPrice = Number(meData?.organization?.per_kg_price) || 0
  const orgPartnerPerKgPrice = Number(meData?.organization?.partner_per_kg_price) || 0
  const orgSeaShippingRate = Number(meData?.organization?.sea_shipping_rate) || 0
  const orgPromoRate = Number(meData?.organization?.promo_rate) || 0

  // Check if current user is an admin
  const isAdmin = useMemo(() => {
    if (meData?.role) return meData.role === 'ADMIN'
    const saved = localStorage.getItem('current_user')
    if (saved) {
      try {
        const u = JSON.parse(saved)
        return u?.role === 'ADMIN'
      } catch {
        return false
      }
    }
    return false
  }, [meData?.role])

  // Set default "Recorded By (Staff)" to current logged-in account owner
  useEffect(() => {
    if (meData?.id) {
      setFormData(prev => ({
        ...prev,
        recorded_by_id: prev.recorded_by_id || meData.id
      }))
    }
  }, [meData?.id])

  const [hasPackaging, setHasPackaging] = useState<'NO' | 'YES'>('NO')
  const [hasDoorstepDelivery, setHasDoorstepDelivery] = useState<'NO' | 'YES'>('NO')

  // Custom Pricing (Manual Rate Breakdown Override) State
  const [isCustomPricing, setIsCustomPricing] = useState<boolean>(false)
  const [customPerKgRate, setCustomPerKgRate] = useState<string>('')
  const [customPerKgCurrency, setCustomPerKgCurrency] = useState<'GBP' | 'NGN'>('GBP')
  const [customPackagingFee, setCustomPackagingFee] = useState<string>('')
  const [customDoorstepFee, setCustomDoorstepFee] = useState<string>('')
  const [customExchangeRate, setCustomExchangeRate] = useState<string>('')

  const createPromoPkgRef = useRef<HTMLInputElement>(null)
  const editPromoPkgRef = useRef<HTMLInputElement>(null)

  const recalculateTotalAmount = (
    currentHasPackaging: 'YES' | 'NO',
    parcelCountStr: string,
    currentHasDoorstep: 'YES' | 'NO',
    weightKgStr?: string,
    discountStr?: string,
    partnerIdOverride?: string,
    partnerNameOverride?: string,
    shippingTypeOverride?: string,
    isPromoOverride?: boolean,
    promoPackagingFeeOverride?: string,
    promoDoorstepFeeOverride?: string,
    extraChargesStr?: string,
    customPricingActiveOverride?: boolean,
    customPerKgOverride?: string,
    customPackagingFeeOverride?: string,
    customDoorstepFeeOverride?: string,
    customExchangeRateOverride?: string,
    customPerKgCurrencyOverride?: 'GBP' | 'NGN'
  ) => {
    const numParcels = parseInt(parcelCountStr) || 0
    const weightKg = parseFloat(weightKgStr !== undefined ? weightKgStr : formData.weight_kg) || 0

    // Determine partner, promo & shipping type pricing
    const pId = partnerIdOverride !== undefined ? partnerIdOverride : formData.partner_id
    const pName = partnerNameOverride !== undefined ? partnerNameOverride : formData.partner_name
    const isPartner = Boolean((pId && pId.trim() !== '') || (pName && pName.trim() !== ''))
    const shipType = shippingTypeOverride !== undefined ? shippingTypeOverride : formData.shipping_type
    const isPromo = isPromoOverride !== undefined ? isPromoOverride : Boolean(formData.is_promo)
    const promoPkgFeeStr = promoPackagingFeeOverride !== undefined ? promoPackagingFeeOverride : String(formData.promo_packaging_fee ?? '')
    const promoDsFeeStr = promoDoorstepFeeOverride !== undefined ? promoDoorstepFeeOverride : String(formData.promo_doorstep_fee ?? '')
    const extraChargesVal = parseFloat(extraChargesStr !== undefined ? extraChargesStr : formData.extra_charges) || 0

    // Determine active custom pricing & exchange rate
    const activeCustom = customPricingActiveOverride !== undefined ? customPricingActiveOverride : isCustomPricing
    const cExRate = customExchangeRateOverride !== undefined ? customExchangeRateOverride : customExchangeRate
    const effectiveExRate = (activeCustom && cExRate !== '' && !isNaN(parseFloat(cExRate))) ? parseFloat(cExRate) : orgExchangeRate

    let parcelFee = 0
    if (currentHasPackaging === 'YES') {
      const parcelsForPackaging = numParcels > 0 ? numParcels : 1
      const cPkg = customPackagingFeeOverride !== undefined ? customPackagingFeeOverride : customPackagingFee
      if (activeCustom && cPkg !== '' && !isNaN(parseFloat(cPkg))) {
        parcelFee = parcelsForPackaging * parseFloat(cPkg)
      } else if (isPromo && promoPkgFeeStr !== '' && !isNaN(parseFloat(promoPkgFeeStr))) {
        parcelFee = parcelsForPackaging * parseFloat(promoPkgFeeStr)
      } else {
        parcelFee = parcelsForPackaging * orgParcelRate
      }
    }

    let doorstepFee = 0
    if (currentHasDoorstep === 'YES') {
      const parcelsForDoorstep = numParcels > 0 ? numParcels : 1
      const cDs = customDoorstepFeeOverride !== undefined ? customDoorstepFeeOverride : customDoorstepFee
      if (activeCustom && cDs !== '' && !isNaN(parseFloat(cDs))) {
        doorstepFee = parcelsForDoorstep * parseFloat(cDs) * effectiveExRate
      } else if (isPromo && promoDsFeeStr !== '' && !isNaN(parseFloat(promoDsFeeStr))) {
        doorstepFee = parseFloat(promoDsFeeStr) * effectiveExRate
      } else {
        doorstepFee = parcelsForDoorstep * orgDoorstepRate * effectiveExRate
      }
    }

    let effectivePerKgPrice = orgPerKgPrice
    let isRateInNgn = false
    const activePerKgCurrency = customPerKgCurrencyOverride !== undefined ? customPerKgCurrencyOverride : (customPerKgCurrency || (formData.per_kg_currency as 'GBP' | 'NGN') || 'GBP')
    const cPerKg = customPerKgOverride !== undefined ? customPerKgOverride : (customPerKgRate || (formData.per_kg_price ? String(formData.per_kg_price) : ''))
    if (activeCustom && cPerKg !== '' && !isNaN(parseFloat(cPerKg))) {
      effectivePerKgPrice = parseFloat(cPerKg)
      if (activePerKgCurrency === 'NGN') {
        isRateInNgn = true
      }
    } else if (isPromo && orgPromoRate > 0) {
      effectivePerKgPrice = orgPromoRate
    } else if (shipType === 'SEA' && orgSeaShippingRate > 0) {
      effectivePerKgPrice = orgSeaShippingRate
    } else if (isPartner && orgPartnerPerKgPrice > 0) {
      effectivePerKgPrice = orgPartnerPerKgPrice
    }

    const weightFee = isRateInNgn
      ? weightKg * effectivePerKgPrice
      : weightKg * effectivePerKgPrice * effectiveExRate
    const extraChargesNgn = formData.currency === 'GBP' ? extraChargesVal * effectiveExRate : extraChargesVal
    const subtotalNgn = parcelFee + doorstepFee + weightFee + extraChargesNgn

    const discountPct = parseFloat(discountStr !== undefined ? discountStr : formData.discount_percentage) || 0
    const discountNgn = subtotalNgn * (discountPct / 100)

    const finalTotalNgn = Math.max(0, subtotalNgn - discountNgn).toFixed(2)
    handleAmountNgnChange(finalTotalNgn, effectiveExRate)
  }

  const handleCustomPricingToggle = (enable: boolean) => {
    setIsCustomPricing(enable)
    if (enable) {
      const isPartner = Boolean((formData.partner_id && formData.partner_id.trim() !== '') || (formData.partner_name && formData.partner_name.trim() !== ''))
      const shipType = formData.shipping_type
      const isPromo = Boolean(formData.is_promo)
      let baseKg = orgPerKgPrice
      if (isPromo && orgPromoRate > 0) baseKg = orgPromoRate
      else if (shipType === 'SEA' && orgSeaShippingRate > 0) baseKg = orgSeaShippingRate
      else if (isPartner && orgPartnerPerKgPrice > 0) baseKg = orgPartnerPerKgPrice

      const initEx = customExchangeRate || (formData.conversion_rate && Number(formData.conversion_rate) > 1 ? formData.conversion_rate : String(orgExchangeRate || '2000'))
      const exNum = parseFloat(initEx) || 2000

      const activeCurr = customPerKgCurrency || (formData.per_kg_currency as 'GBP' | 'NGN') || 'GBP'
      const existingRate = customPerKgRate || (formData.per_kg_price ? String(formData.per_kg_price) : '')
      const initPerKg = existingRate || (activeCurr === 'NGN' ? String(Math.round(baseKg * exNum)) : String(baseKg || '3.90'))
      const initPkg = customPackagingFee || (formData.promo_packaging_fee ? String(formData.promo_packaging_fee) : String(orgParcelRate || '3000'))
      const initDs = customDoorstepFee || (formData.promo_doorstep_fee ? String(formData.promo_doorstep_fee) : String(orgDoorstepRate || '15'))

      setCustomPerKgRate(initPerKg)
      setCustomPackagingFee(initPkg)
      setCustomDoorstepFee(initDs)
      setCustomExchangeRate(initEx)
      setCustomPerKgCurrency(activeCurr)

      setFormData(prev => ({
        ...prev,
        per_kg_price: initPerKg,
        per_kg_currency: activeCurr,
        conversion_rate: initEx,
        promo_packaging_fee: initPkg,
        promo_doorstep_fee: initDs
      }))

      recalculateTotalAmount(
        hasPackaging,
        formData.number_of_carton,
        hasDoorstepDelivery,
        formData.weight_kg,
        formData.discount_percentage,
        formData.partner_id,
        formData.partner_name,
        formData.shipping_type,
        formData.is_promo,
        initPkg,
        initDs,
        formData.extra_charges,
        true,
        initPerKg,
        initPkg,
        initDs,
        initEx,
        activeCurr
      )
    } else {
      setFormData(prev => ({
        ...prev,
        per_kg_price: '',
        conversion_rate: String(orgExchangeRate),
        promo_packaging_fee: '',
        promo_doorstep_fee: ''
      }))
      recalculateTotalAmount(
        hasPackaging,
        formData.number_of_carton,
        hasDoorstepDelivery,
        formData.weight_kg,
        formData.discount_percentage,
        formData.partner_id,
        formData.partner_name,
        formData.shipping_type,
        formData.is_promo,
        '',
        '',
        formData.extra_charges,
        false,
        '',
        '',
        '',
        String(orgExchangeRate),
        'GBP'
      )
    }
  }

  const handleCustomPerKgCurrencyChange = (newCurr: 'GBP' | 'NGN') => {
    if (newCurr === customPerKgCurrency) return
    setCustomPerKgCurrency(newCurr)
    const effectiveEx = (customExchangeRate && !isNaN(parseFloat(customExchangeRate))) ? parseFloat(customExchangeRate) : orgExchangeRate

    let updatedVal = customPerKgRate
    if (customPerKgRate && !isNaN(parseFloat(customPerKgRate))) {
      const curVal = parseFloat(customPerKgRate)
      if (newCurr === 'NGN') {
        updatedVal = String(Math.round(curVal * effectiveEx))
      } else {
        updatedVal = String(parseFloat((curVal / effectiveEx).toFixed(2)))
      }
      setCustomPerKgRate(updatedVal)
    }
    setFormData(prev => ({
      ...prev,
      per_kg_currency: newCurr,
      per_kg_price: updatedVal
    }))

    recalculateTotalAmount(
      hasPackaging,
      formData.number_of_carton,
      hasDoorstepDelivery,
      formData.weight_kg,
      formData.discount_percentage,
      formData.partner_id,
      formData.partner_name,
      formData.shipping_type,
      formData.is_promo,
      undefined,
      undefined,
      formData.extra_charges,
      isCustomPricing,
      updatedVal,
      undefined,
      undefined,
      undefined,
      newCurr
    )
  }

  const handleCustomPerKgChange = (val: string) => {
    setCustomPerKgRate(val)
    setFormData(prev => ({ ...prev, per_kg_price: val }))
    recalculateTotalAmount(
      hasPackaging,
      formData.number_of_carton,
      hasDoorstepDelivery,
      formData.weight_kg,
      formData.discount_percentage,
      formData.partner_id,
      formData.partner_name,
      formData.shipping_type,
      formData.is_promo,
      undefined,
      undefined,
      formData.extra_charges,
      true,
      val,
      undefined,
      undefined,
      undefined,
      customPerKgCurrency
    )
  }

  const handleCustomPkgFeeChange = (val: string) => {
    setCustomPackagingFee(val)
    setFormData(prev => ({ ...prev, promo_packaging_fee: val }))
    recalculateTotalAmount(
      hasPackaging,
      formData.number_of_carton,
      hasDoorstepDelivery,
      formData.weight_kg,
      formData.discount_percentage,
      formData.partner_id,
      formData.partner_name,
      formData.shipping_type,
      formData.is_promo,
      val,
      undefined,
      formData.extra_charges,
      true,
      undefined,
      val
    )
  }

  const handleCustomDsFeeChange = (val: string) => {
    setCustomDoorstepFee(val)
    setFormData(prev => ({ ...prev, promo_doorstep_fee: val }))
    recalculateTotalAmount(
      hasPackaging,
      formData.number_of_carton,
      hasDoorstepDelivery,
      formData.weight_kg,
      formData.discount_percentage,
      formData.partner_id,
      formData.partner_name,
      formData.shipping_type,
      formData.is_promo,
      undefined,
      val,
      formData.extra_charges,
      true,
      undefined,
      undefined,
      val
    )
  }

  const handleCustomExRateChange = (val: string) => {
    setCustomExchangeRate(val)
    setFormData(prev => ({ ...prev, conversion_rate: val }))
    recalculateTotalAmount(
      hasPackaging,
      formData.number_of_carton,
      hasDoorstepDelivery,
      formData.weight_kg,
      formData.discount_percentage,
      formData.partner_id,
      formData.partner_name,
      formData.shipping_type,
      formData.is_promo,
      undefined,
      undefined,
      formData.extra_charges,
      true,
      undefined,
      undefined,
      undefined,
      val
    )
  }

  const handlePromoToggle = (val: 'YES' | 'NO') => {
    const isPromo = val === 'YES'
    setFormData(prev => {
      const next = { ...prev, is_promo: isPromo }
      recalculateTotalAmount(
        hasPackaging,
        next.number_of_carton,
        hasDoorstepDelivery,
        next.weight_kg,
        next.discount_percentage,
        next.partner_id,
        next.partner_name,
        next.shipping_type,
        isPromo
      )
      return next
    })
    if (isPromo) {
      setTimeout(() => {
        createPromoPkgRef.current?.focus()
        editPromoPkgRef.current?.focus()
      }, 50)
    }
  }

  const handleHasPackagingToggle = (val: 'YES' | 'NO') => {
    setHasPackaging(val)
    recalculateTotalAmount(val, formData.number_of_carton, hasDoorstepDelivery)
  }

  const handleParcelCountChange = (count: string) => {
    setFormData(prev => ({ ...prev, number_of_carton: count }))
    recalculateTotalAmount(hasPackaging, count, hasDoorstepDelivery)
  }

  const handleHasDoorstepToggle = (val: 'YES' | 'NO') => {
    setHasDoorstepDelivery(val)
    recalculateTotalAmount(hasPackaging, formData.number_of_carton, val)
  }

  const handleAmountNgnChange = (val: string, exRateOverride?: number) => {
    const currentEx = exRateOverride || ((isCustomPricing && customExchangeRate && !isNaN(parseFloat(customExchangeRate))) ? parseFloat(customExchangeRate) : orgExchangeRate)
    setAmountNgn(val)
    const valNum = parseFloat(val)
    if (!isNaN(valNum) && val !== '') {
      const convGbp = (valNum / currentEx).toFixed(2)
      setAmountGbp(convGbp)
      if (formData.currency === 'GBP') {
        setFormData(prev => ({ ...prev, amount: convGbp, conversion_rate: String(currentEx) }))
      } else {
        setFormData(prev => ({ ...prev, amount: val, conversion_rate: String(currentEx) }))
      }
    } else {
      setAmountGbp('')
      setFormData(prev => ({ ...prev, amount: '' }))
    }
  }

  const handleAmountGbpChange = (val: string, exRateOverride?: number) => {
    const currentEx = exRateOverride || ((isCustomPricing && customExchangeRate && !isNaN(parseFloat(customExchangeRate))) ? parseFloat(customExchangeRate) : orgExchangeRate)
    setAmountGbp(val)
    const valNum = parseFloat(val)
    if (!isNaN(valNum) && val !== '') {
      const convNgn = (valNum * currentEx).toFixed(2)
      setAmountNgn(convNgn)
      if (formData.currency === 'GBP') {
        setFormData(prev => ({ ...prev, amount: val, conversion_rate: String(currentEx) }))
      } else {
        setFormData(prev => ({ ...prev, amount: convNgn, conversion_rate: '1.0000' }))
      }
    } else {
      setAmountNgn('')
      setFormData(prev => ({ ...prev, amount: '' }))
    }
  }

  // Escalation Form State
  const [escalationFormData, setEscalationFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    shipment_id: '',
    customer_id: '',
    customer_name: '',
    escalation_type: 'DELAY' as EscalationType,
    priority: 'MEDIUM' as EscalationPriority,
    complaint_summary: '',
    status: 'OPEN' as EscalationStatus,
    internal: '',
    escalation_to_id: '',
    resolution: '',
    resolution_date: ''
  })
  const [escalationFormError, setEscalationFormError] = useState('')

  // 1. Fetch Shipments list
  const { data: shipmentsData, isLoading, isError } = useQuery({
    queryKey: ['shipments', debouncedSearchTerm, statusFilter, paymentFilter],
    queryFn: async () => {
      const response = await apiClient.get<Shipment[]>('/shipments/', {
        params: {
          search: debouncedSearchTerm || undefined,
          shipment_status: statusFilter || undefined,
          payment_status: paymentFilter || undefined
        }
      })
      return response.data
    },
    placeholderData: (previousData) => previousData
  })

  // 1b. Fetch Shipment Escalations list
  const { data: escalationsData, isLoading: isEscalationsLoading, isError: isEscalationsError } = useQuery({
    queryKey: ['shipment-escalations', debouncedEscalationSearchTerm, escalationTypeFilter, escalationPriorityFilter, escalationStatusFilter],
    queryFn: async () => {
      const params = {
        search: debouncedEscalationSearchTerm || undefined,
        escalation_type: escalationTypeFilter || undefined,
        priority: escalationPriorityFilter || undefined,
        status: escalationStatusFilter || undefined
      }
      const response = await apiClient.get<ShipmentEscalation[]>('/shipment-escalations/', { params })
      return response.data
    },
    placeholderData: (previousData) => previousData
  })

  // Escalation Metrics Summary
  const escalationMetrics = useMemo(() => {
    const items = Array.isArray(escalationsData) ? escalationsData : []
    const total = items.length
    const open = items.filter(e => e.status === 'OPEN' || e.status === 'IN_PROGRESS').length
    const urgent = items.filter(e => e.priority === 'URGENT' || e.priority === 'HIGH').length
    const resolved = items.filter(e => e.status === 'RESOLVED' || e.status === 'CLOSED').length
    return { total, open, urgent, resolved }
  }, [escalationsData])

  // Create Escalation Mutation
  const createEscalationMutation = useMutation({
    mutationFn: async (payload: typeof escalationFormData) => {
      const formatted = {
        date: payload.date || null,
        shipment_id: payload.shipment_id || null,
        customer_id: payload.customer_id || null,
        customer_name: payload.customer_name || null,
        escalation_type: payload.escalation_type,
        priority: payload.priority,
        complaint_summary: payload.complaint_summary,
        status: payload.status,
        internal: payload.internal || null,
        escalation_to_id: payload.escalation_to_id || null,
        resolution: payload.resolution || null,
        resolution_date: payload.resolution_date || null
      }
      return await apiClient.post('/shipment-escalations/', formatted)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shipment-escalations'] })
      setIsEscalationModalOpen(false)
      setEscalationFormError('')
      resetEscalationForm()
    },
    onError: (err: any) => {
      const detail = err?.response?.data?.detail
      let errMsg = 'Failed to create escalation'
      if (typeof detail === 'string') errMsg = detail
      else if (err?.message) errMsg = err.message
      setEscalationFormError(errMsg)
    }
  })

  // Update Escalation Mutation
  const updateEscalationMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) => {
      return apiClient.put(`/shipment-escalations/${id}`, data)
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['shipment-escalations'] })
      if (res.data) {
        setSelectedEscalation(res.data)
      }
      setIsEditEscalationModalOpen(false)
      setEditingEscalation(null)
    }
  })

  // Shipment Creation Success Modal State
  const [createdShipmentSuccessData, setCreatedShipmentSuccessData] = useState<{
    shipment: Shipment;
    manifestCode?: string;
  } | null>(null)
  const [isSuccessModalOpen, setIsSuccessModalOpen] = useState(false)
  const [selectedShipmentForLabels, setSelectedShipmentForLabels] = useState<Shipment | null>(null)
  const [isThermalLabelModalOpen, setIsThermalLabelModalOpen] = useState(false)

  // Edit Shipment State & Mutation
  const [editingShipment, setEditingShipment] = useState<Shipment | null>(null)
  const [isEditShipmentModalOpen, setIsEditShipmentModalOpen] = useState(false)
  const [editingEscalation, setEditingEscalation] = useState<ShipmentEscalation | null>(null)
  const [isEditEscalationModalOpen, setIsEditEscalationModalOpen] = useState(false)

  const updateShipmentMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: typeof formData }) => {
      const formatted = {
        sender_id: payload.sender_id || null,
        sender_name: payload.sender_name || null,
        sender_phone: payload.sender_phone || null,
        sender_email: payload.sender_email || null,
        sender_address: payload.sender_address || null,
        receiver_id: payload.receiver_id || null,
        receiver_name: payload.receiver_name,
        receiver_phone: payload.receiver_phone || null,
        receiver_email: payload.receiver_email || null,
        receiver_address: payload.receiver_address || null,
        date: payload.shipment_date || payload.date || null,
        shipment_date: payload.shipment_date || payload.date || null,
        shipment_status: payload.shipment_status,
        payment_status: payload.payment_status,
        shipping_type: payload.shipping_type || 'AIR',
        currency: payload.currency,
        conversion_rate: parseFloat(payload.conversion_rate) || 1.0,
        amount: parseFloat(payload.amount) || 0.0,
        discount_percentage: parseFloat(payload.discount_percentage) || 0.0,
        invoice_number: payload.invoice_number || null,
        number_of_carton: parseInt(payload.number_of_carton) || 1,
        has_packaging: hasPackaging === 'YES',
        has_doorstep_delivery: hasDoorstepDelivery === 'YES',
        video_link: payload.video_link || null,
        is_promo: Boolean(payload.is_promo),
        promo_packaging_fee: ((payload.is_promo || isCustomPricing) && payload.promo_packaging_fee !== '' && payload.promo_packaging_fee !== undefined && payload.promo_packaging_fee !== null) ? parseFloat(String(payload.promo_packaging_fee)) : null,
        promo_doorstep_fee: ((payload.is_promo || isCustomPricing) && payload.promo_doorstep_fee !== '' && payload.promo_doorstep_fee !== undefined && payload.promo_doorstep_fee !== null) ? parseFloat(String(payload.promo_doorstep_fee)) : null,
        per_kg_price: (isCustomPricing && customPerKgRate !== '' && !isNaN(parseFloat(customPerKgRate)))
          ? parseFloat(customPerKgRate)
          : (payload.per_kg_price !== '' && payload.per_kg_price !== undefined && payload.per_kg_price !== null && !isNaN(parseFloat(String(payload.per_kg_price))))
            ? parseFloat(String(payload.per_kg_price))
            : null,
        per_kg_currency: isCustomPricing ? customPerKgCurrency : ((payload.per_kg_currency as 'GBP' | 'NGN') || 'GBP'),
        extra_charges: parseFloat(payload.extra_charges) || 0.0,
        packager: payload.packager || null,
        partner_id: payload.partner_id || null,
        partner_name: payload.partner_name || null,
        item_received: payload.item_received || null,
        items_shipped: payload.items_shipped || null,
        items_recieved: payload.items_recieved || null,
        weight_kg: parseFloat(payload.weight_kg) || 0.0,
        tracking_id: payload.tracking_id || null,
        dpd_tracking_number: payload.dpd_tracking_number || null,
        payment_reference_number: payload.payment_reference_number || null,
        value: parseFloat(payload.value) || 0.0,
        note: payload.note || null,
        recorded_by_id: payload.recorded_by_id || null
      }
      return apiClient.put(`/shipments/${id}`, formatted)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shipments'] })
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['contacts'] })
      queryClient.invalidateQueries({ queryKey: ['contacts-select'] })
      setIsEditShipmentModalOpen(false)
      setEditingShipment(null)
      setFormError('')
      resetForm()
    },
    onError: (err: any) => {
      const detail = err?.response?.data?.detail
      let errMsg = 'Failed to update shipment'
      if (typeof detail === 'string') errMsg = detail
      else if (err?.message) errMsg = err.message
      setFormError(errMsg)
    }
  })

  // Delete Confirmation Dialog State
  const [deleteConfirmState, setDeleteConfirmState] = useState<{
    isOpen: boolean
    title: string
    message: React.ReactNode
    errorMessage?: string | null
    onConfirm: () => void
  }>({
    isOpen: false,
    title: 'Confirm Deletion',
    message: '',
    onConfirm: () => {}
  })

  const closeDeleteDialog = () => {
    setDeleteConfirmState(prev => ({ ...prev, isOpen: false, errorMessage: null }))
  }

  const requestDeleteShipment = (shipmentId: string, identifier?: string) => {
    const label = identifier || 'this shipment'
    setDeleteConfirmState({
      isOpen: true,
      title: 'Delete Shipment',
      message: (
        <span>
          Are you sure you want to delete shipment <strong className="text-white font-semibold">{label}</strong>? All associated records will be permanently removed.
        </span>
      ),
      errorMessage: null,
      onConfirm: () => {
        deleteShipmentMutation.mutate(shipmentId)
      }
    })
  }

  const requestDeleteEscalation = (escalationId: string, identifier?: string) => {
    const label = identifier ? ` "${identifier}"` : ''
    setDeleteConfirmState({
      isOpen: true,
      title: 'Delete Escalation Record',
      message: (
        <span>
          Are you sure you want to delete this escalation record{label ? <> for <strong className="text-white font-semibold">{identifier}</strong></> : ''}? All details will be permanently removed.
        </span>
      ),
      errorMessage: null,
      onConfirm: () => {
        deleteEscalationMutation.mutate(escalationId)
      }
    })
  }

  // Delete Shipment Mutation
  const deleteShipmentMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiClient.delete(`/shipments/${id}`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shipments'] })
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      setIsDetailDrawerOpen(false)
      setSelectedShipment(null)
      setIsEditShipmentModalOpen(false)
      setEditingShipment(null)
      closeDeleteDialog()
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.detail || err.message || 'Failed to delete shipment'
      setDeleteConfirmState(prev => ({ ...prev, errorMessage: msg }))
    }
  })

  const handleOpenEditShipmentModal = (shipment: Shipment) => {
    setEditingShipment(shipment)
    setFormData({
      sender_name: shipment.sender_name || '',
      sender_id: shipment.sender?.id || '',
      sender_phone: shipment.sender_phone || '',
      sender_email: shipment.sender_email || '',
      sender_address: shipment.sender_address || '',
      receiver_name: shipment.receiver_name || '',
      receiver_id: shipment.receiver?.id || '',
      receiver_phone: shipment.receiver_phone || '',
      receiver_email: shipment.receiver_email || '',
      receiver_address: shipment.receiver_address || '',
      date: (() => {
        const raw = shipment.shipment_date || shipment.date
        if (!raw) return new Date().toISOString().split('T')[0]
        try {
          const d = new Date(raw)
          return isNaN(d.getTime()) ? new Date().toISOString().split('T')[0] : d.toISOString().split('T')[0]
        } catch {
          return new Date().toISOString().split('T')[0]
        }
      })(),
      shipment_date: (() => {
        const raw = shipment.shipment_date || shipment.date
        if (!raw) return new Date().toISOString().split('T')[0]
        try {
          const d = new Date(raw)
          return isNaN(d.getTime()) ? new Date().toISOString().split('T')[0] : d.toISOString().split('T')[0]
        } catch {
          return new Date().toISOString().split('T')[0]
        }
      })(),
      shipment_status: shipment.shipment_status || 'PENDING',
      payment_status: shipment.payment_status || 'UNPAID',
      shipping_type: shipment.shipping_type || 'AIR',
      currency: shipment.currency || 'NGN',
      conversion_rate: shipment.conversion_rate ? String(shipment.conversion_rate) : '1.0000',
      amount: shipment.amount ? String(shipment.amount) : '',
      discount_percentage: shipment.discount_percentage ? String(shipment.discount_percentage) : '',
      invoice_number: shipment.invoice_number || '',
      number_of_carton: shipment.number_of_carton ? String(shipment.number_of_carton) : '1',
      packager: shipment.packager || '',
      partner_id: shipment.partner?.id || '',
      partner_name: shipment.partner_name || '',
      item_received: shipment.item_received || '',
      items_shipped: shipment.items_shipped || '',
      items_recieved: shipment.items_recieved || '',
      weight_kg: shipment.weight_kg ? String(shipment.weight_kg) : '',
      tracking_id: shipment.tracking_id || shipment.dpd_tracking_number || '',
      dpd_tracking_number: shipment.dpd_tracking_number || shipment.tracking_id || '',
      payment_reference_number: shipment.payment_reference_number || '',
      value: shipment.value ? String(shipment.value) : '',
      note: shipment.note || '',
      recorded_by_id: shipment.recorded_by?.id || '',
      is_promo: Boolean(shipment.is_promo),
      promo_packaging_fee: shipment.promo_packaging_fee !== undefined && shipment.promo_packaging_fee !== null ? String(shipment.promo_packaging_fee) : '',
      promo_doorstep_fee: shipment.promo_doorstep_fee !== undefined && shipment.promo_doorstep_fee !== null ? String(shipment.promo_doorstep_fee) : '',
      per_kg_price: shipment.per_kg_price !== undefined && shipment.per_kg_price !== null ? String(shipment.per_kg_price) : '',
      per_kg_currency: (shipment.per_kg_currency as any) || 'GBP',
      extra_charges: shipment.extra_charges ? String(shipment.extra_charges) : '',
      video_link: shipment.video_link || ''
    })
    const amt = shipment.amount ? Number(shipment.amount) : 0
    const cNum = shipment.number_of_carton ? Number(shipment.number_of_carton) : 0
    setHasPackaging(shipment.has_packaging ? 'YES' : 'NO')
    setHasDoorstepDelivery(shipment.has_doorstep_delivery ? 'YES' : 'NO')
    const hasCustomRates = Boolean(
      (shipment.per_kg_price !== null && shipment.per_kg_price !== undefined) ||
      shipment.promo_packaging_fee ||
      shipment.promo_doorstep_fee ||
      (shipment.conversion_rate && Number(shipment.conversion_rate) !== 1 && Number(shipment.conversion_rate) !== orgExchangeRate)
    )
    setIsCustomPricing(hasCustomRates)
    setCustomPerKgRate(shipment.per_kg_price !== undefined && shipment.per_kg_price !== null ? String(shipment.per_kg_price) : '')
    setCustomPerKgCurrency((shipment.per_kg_currency as any) || 'GBP')
    setCustomPackagingFee(shipment.promo_packaging_fee ? String(shipment.promo_packaging_fee) : '')
    setCustomDoorstepFee(shipment.promo_doorstep_fee ? String(shipment.promo_doorstep_fee) : '')
    setCustomExchangeRate(shipment.conversion_rate ? String(shipment.conversion_rate) : '')
    const activeEx = (hasCustomRates && shipment.conversion_rate && Number(shipment.conversion_rate) > 0) ? Number(shipment.conversion_rate) : orgExchangeRate
    if (shipment.currency === 'GBP') {
      setAmountGbp(amt > 0 ? String(amt) : '')
      setAmountNgn(amt > 0 ? (amt * activeEx).toFixed(2) : '')
    } else {
      setAmountNgn(amt > 0 ? String(amt) : '')
      setAmountGbp(amt > 0 ? (amt / activeEx).toFixed(2) : '')
    }
    setActiveTab('shipment')
    setIsEditShipmentModalOpen(true)
  }

  const handleOpenEditEscalationModal = (escalation: ShipmentEscalation) => {
    setEditingEscalation(escalation)
    setEscalationFormData({
      date: escalation.date ? new Date(escalation.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      shipment_id: escalation.shipment?.id || '',
      customer_id: escalation.customer?.id || '',
      customer_name: escalation.customer_name || '',
      escalation_type: escalation.escalation_type || 'DELAY',
      priority: escalation.priority || 'MEDIUM',
      complaint_summary: escalation.complaint_summary || '',
      status: escalation.status || 'OPEN',
      internal: escalation.internal || '',
      escalation_to_id: escalation.escalation_to?.id || '',
      resolution: escalation.resolution || '',
      resolution_date: escalation.resolution_date ? new Date(escalation.resolution_date).toISOString().split('T')[0] : ''
    })
    setIsEditEscalationModalOpen(true)
  }

  const handleEditEscalationSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingEscalation) return
    if (!escalationFormData.complaint_summary.trim()) {
      setEscalationFormError('Complaint Summary is required.')
      return
    }
    updateEscalationMutation.mutate({
      id: editingEscalation.id,
      data: {
        ...escalationFormData,
        date: escalationFormData.date || null,
        shipment_id: escalationFormData.shipment_id || null,
        customer_id: escalationFormData.customer_id || null,
        customer_name: escalationFormData.customer_name || null,
        internal: escalationFormData.internal || null,
        escalation_to_id: escalationFormData.escalation_to_id || null,
        resolution: escalationFormData.resolution || null,
        resolution_date: escalationFormData.resolution_date || null
      }
    })
  }

  // Delete Escalation Mutation
  const deleteEscalationMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiClient.delete(`/shipment-escalations/${id}`)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shipment-escalations'] })
      setIsEscalationDrawerOpen(false)
      setSelectedEscalation(null)
      setIsEditEscalationModalOpen(false)
      setEditingEscalation(null)
      closeDeleteDialog()
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.detail || err.message || 'Failed to delete escalation'
      setDeleteConfirmState(prev => ({ ...prev, errorMessage: msg }))
    }
  })

  const resetEscalationForm = () => {
    setEscalationFormData({
      date: new Date().toISOString().split('T')[0],
      shipment_id: '',
      customer_id: '',
      customer_name: '',
      escalation_type: 'DELAY',
      priority: 'MEDIUM',
      complaint_summary: '',
      status: 'OPEN',
      internal: '',
      escalation_to_id: '',
      resolution: '',
      resolution_date: ''
    })
  }

  const handleEscalateShipment = (shipment: Shipment) => {
    setEscalationFormData({
      date: new Date().toISOString().split('T')[0],
      shipment_id: shipment.id,
      customer_id: shipment.receiver?.id || shipment.sender?.id || '',
      customer_name: shipment.receiver_name || shipment.sender_name || '',
      escalation_type: 'DELAY',
      priority: 'HIGH',
      complaint_summary: `Escalation issue logged for shipment tracking ID: ${shipment.tracking_id}`,
      status: 'OPEN',
      internal: '',
      escalation_to_id: '',
      resolution: '',
      resolution_date: ''
    })
    setIsDetailDrawerOpen(false)
    setIsEscalationModalOpen(true)
  }


  // 2. Fetch Contacts for Sender / Receiver / Partner selection
  const { data: contactsData } = useQuery({
    queryKey: ['contacts-select'],
    queryFn: async () => {
      const response = await apiClient.get<any>('/contacts/?limit=500')
      return response.data?.items || (Array.isArray(response.data) ? response.data : [])
    }
  })

  // Filter partners (status === 'PARTNER')
  const partnersList = useMemo(() => {
    return contactsData?.filter(c => c.status === 'PARTNER') || []
  }, [contactsData])

  // 3. Fetch Staff Members for dropdowns
  const { data: usersData } = useQuery({
    queryKey: ['users-select'],
    queryFn: async () => {
      const response = await apiClient.get<User[]>('/accounts/')
      return response.data
    }
  })

  // Filter Admins & Managers for Escalation dropdown
  const adminManagerUsers = useMemo(() => {
    return usersData?.filter(u => u.role === 'ADMIN' || u.role === 'MANAGER') || []
  }, [usersData])

  // Metrics summary calculations
  const metrics = useMemo(() => {
    const items = Array.isArray(shipmentsData) ? shipmentsData : []
    const total = items.length
    const inTransit = items.filter(s => s.shipment_status === 'IN_TRANSIT').length
    const delivered = items.filter(s => s.shipment_status === 'DELIVERED').length
    const totalRevenue = items.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0)
    return { total, inTransit, delivered, totalRevenue }
  }, [shipmentsData])

  // 24-Hour Staff Shipment Creation Tracker (Resets Daily at 8:00 AM)
  const staffDailyMetrics = useMemo(() => {
    const items = Array.isArray(shipmentsData) ? shipmentsData : []

    const now = new Date()
    const cutoff = new Date(now)
    cutoff.setHours(8, 0, 0, 0)
    if (now.getTime() < cutoff.getTime()) {
      cutoff.setDate(cutoff.getDate() - 1)
    }

    const recentShipments = items.filter(s => {
      if (!s.created_at) return false
      const createdDate = new Date(s.created_at)
      return createdDate.getTime() >= cutoff.getTime()
    })

    const countsMap: { [key: string]: { name: string; role?: string; count: number } } = {}

    recentShipments.forEach(s => {
      let key = 'unassigned'
      let name = 'Unassigned Staff'
      let role = ''

      if (s.recorded_by) {
        key = s.recorded_by.id || s.recorded_by.email || s.recorded_by.first_name || 'recorded'
        const fName = s.recorded_by.first_name || ''
        const lName = s.recorded_by.last_name || ''
        name = `${fName} ${lName}`.trim() || s.recorded_by.email || 'Staff'
        role = s.recorded_by.role || ''
      } else if (s.packager) {
        key = `packager-${s.packager}`
        name = s.packager
        role = 'Packager'
      }

      if (!countsMap[key]) {
        countsMap[key] = { name, role, count: 0 }
      }
      countsMap[key].count += 1
    })

    const leaderboard = Object.values(countsMap).sort((a, b) => b.count - a.count)
    const totalToday = recentShipments.length

    const isTodayCutoff = cutoff.toDateString() === now.toDateString()
    const cutoffLabel = isTodayCutoff ? '8:00 AM Today' : '8:00 AM Yesterday'

    return {
      cutoff,
      cutoffLabel,
      totalToday,
      leaderboard
    }
  }, [shipmentsData])

  // Create Shipment Mutation
  const createShipmentMutation = useMutation({
    mutationFn: async (payload: typeof formData) => {
      const formatted = {
        sender_id: payload.sender_id || null,
        sender_name: payload.sender_name || null,
        sender_phone: payload.sender_phone || null,
        sender_email: payload.sender_email || null,
        sender_address: payload.sender_address || null,
        receiver_id: payload.receiver_id || null,
        receiver_name: payload.receiver_name,
        receiver_phone: payload.receiver_phone || null,
        receiver_email: payload.receiver_email || null,
        receiver_address: payload.receiver_address || null,
        date: payload.shipment_date || payload.date || null,
        shipment_date: payload.shipment_date || payload.date || null,
        shipment_status: payload.shipment_status,
        payment_status: payload.payment_status,
        shipping_type: payload.shipping_type || 'AIR',
        currency: payload.currency,
        conversion_rate: parseFloat(payload.conversion_rate) || 1.0,
        amount: parseFloat(payload.amount) || 0.0,
        discount_percentage: parseFloat(payload.discount_percentage) || 0.0,
        invoice_number: payload.invoice_number || null,
        number_of_carton: parseInt(payload.number_of_carton) || 1,
        has_packaging: hasPackaging === 'YES',
        has_doorstep_delivery: hasDoorstepDelivery === 'YES',
        video_link: payload.video_link || null,
        is_promo: Boolean(payload.is_promo),
        promo_packaging_fee: ((payload.is_promo || isCustomPricing) && payload.promo_packaging_fee !== '' && payload.promo_packaging_fee !== undefined && payload.promo_packaging_fee !== null) ? parseFloat(String(payload.promo_packaging_fee)) : null,
        promo_doorstep_fee: ((payload.is_promo || isCustomPricing) && payload.promo_doorstep_fee !== '' && payload.promo_doorstep_fee !== undefined && payload.promo_doorstep_fee !== null) ? parseFloat(String(payload.promo_doorstep_fee)) : null,
        per_kg_price: (isCustomPricing && customPerKgRate !== '' && !isNaN(parseFloat(customPerKgRate)))
          ? parseFloat(customPerKgRate)
          : (payload.per_kg_price !== '' && payload.per_kg_price !== undefined && payload.per_kg_price !== null && !isNaN(parseFloat(String(payload.per_kg_price))))
            ? parseFloat(String(payload.per_kg_price))
            : null,
        per_kg_currency: isCustomPricing ? customPerKgCurrency : ((payload.per_kg_currency as 'GBP' | 'NGN') || 'GBP'),
        extra_charges: parseFloat(payload.extra_charges) || 0.0,
        packager: payload.packager || null,
        partner_id: payload.partner_id || null,
        partner_name: payload.partner_name || null,
        item_received: payload.item_received || null,
        items_shipped: payload.items_shipped || null,
        items_recieved: payload.items_recieved || null,
        weight_kg: parseFloat(payload.weight_kg) || 0.0,
        tracking_id: payload.tracking_id || null,
        dpd_tracking_number: payload.dpd_tracking_number || null,
        payment_reference_number: payload.payment_reference_number || null,
        value: parseFloat(payload.value) || 0.0,
        note: payload.note || null,
        recorded_by_id: payload.recorded_by_id || null
      }
      return apiClient.post('/shipments/', formatted)
    },
    onSuccess: async (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['shipments'] })
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['contacts'] })
      queryClient.invalidateQueries({ queryKey: ['contacts-select'] })
      setIsModalOpen(false)
      setFormError('')
      resetForm()

      const savedShipment = res?.data
      let mCode = savedShipment?.manifest?.access_code || null

      const targetShipDate = savedShipment?.shipment_date || savedShipment?.date || formData.shipment_date || formData.date || new Date().toISOString().split('T')[0]

      if (!mCode && targetShipDate) {
        try {
          const mRes = await apiClient.get<any>(`/shipments/manifest/by-date/${targetShipDate}/`)
          if (mRes.data?.access_code) {
            mCode = mRes.data.access_code
            if (savedShipment) {
              if (!savedShipment.manifest) savedShipment.manifest = {}
              savedShipment.manifest.access_code = mCode
            }
          }
        } catch (err) {
          console.error("Failed to resolve manifest code by date:", err)
        }
      }

      const invNumber = savedShipment?.invoice_number || formData.invoice_number
      if (invNumber) {
        try {
          const invRes = await apiClient.get<any>(`/invoices/?search=${encodeURIComponent(invNumber)}`)
          const items = invRes.data?.items || (Array.isArray(invRes.data) ? invRes.data : [])
          let matched = items.find((i: any) => i.invoice_number === invNumber)
          if (!matched && savedShipment) {
            matched = shipmentToInvoice(savedShipment)
          } else if (matched && savedShipment) {
            const synthesized = shipmentToInvoice(savedShipment)
            matched.items = (matched.items || []).map((item: LogisticsItem, idx: number) => {
              const synthItem = synthesized.items?.[idx] || synthesized.items?.[0]
              return {
                ...item,
                rate_per_kg_gbp: synthItem?.rate_per_kg_gbp ?? item.rate_per_kg_gbp,
                rate_per_kg_ngn: synthItem?.rate_per_kg_ngn ?? item.rate_per_kg_ngn,
                unit_price_gbp: synthItem?.unit_price_gbp ?? item.unit_price_gbp,
                unit_price_ngn: synthItem?.unit_price_ngn ?? item.unit_price_ngn,
                price_gbp: synthItem?.price_gbp ?? item.price_gbp,
                price_ngn: synthItem?.price_ngn ?? item.price_ngn,
                total_gbp: synthItem?.total_gbp ?? item.total_gbp,
                total_ngn: synthItem?.total_ngn ?? item.total_ngn,
              }
            })
          }
          if (matched) {
            if (!matched.manifest && savedShipment?.manifest) {
              matched.manifest = savedShipment.manifest
            }
            setSelectedInvoiceForModal(matched)
          }
        } catch (err) {
          console.error("Error fetching invoice modal after shipment creation:", err)
          if (savedShipment) {
            const invObj = shipmentToInvoice(savedShipment)
            invObj.manifest = savedShipment.manifest
            setSelectedInvoiceForModal(invObj)
          }
        }
      }

      if (savedShipment) {
        setCreatedShipmentSuccessData({
          shipment: savedShipment,
          manifestCode: mCode
        })
        setIsSuccessModalOpen(true)
      }
    },
    onError: (err: any) => {
      const detail = err?.response?.data?.detail
      let errMsg = 'Failed to create shipment'
      if (typeof detail === 'string') {
        errMsg = detail
      } else if (Array.isArray(detail)) {
        errMsg = detail.map((d: any) => {
          if (typeof d === 'string') return d
          const loc = Array.isArray(d?.loc) ? d.loc.filter((l: any) => l !== 'body').join('.') : ''
          const msg = d?.msg || JSON.stringify(d)
          return loc ? `${loc}: ${msg}` : msg
        }).join(', ')
      } else if (detail && typeof detail === 'object') {
        errMsg = JSON.stringify(detail)
      } else if (err?.message) {
        errMsg = err.message
      }
      setFormError(errMsg)
    }
  })

  const resetForm = () => {
    setFormData({
      sender_name: '',
      sender_id: '',
      sender_phone: '',
      sender_email: '',
      sender_address: '',
      receiver_name: '',
      receiver_id: '',
      receiver_phone: '',
      receiver_email: '',
      receiver_address: '',
      date: new Date().toISOString().split('T')[0],
      shipment_date: new Date().toISOString().split('T')[0],
      shipment_status: 'PENDING',
      payment_status: 'UNPAID',
      shipping_type: 'AIR',
      currency: 'NGN',
      conversion_rate: '1.0000',
      amount: '',
      discount_percentage: '',
      invoice_number: '',
      number_of_carton: '1',
      packager: '',
      partner_id: '',
      partner_name: '',
      item_received: '',
      items_shipped: '',
      items_recieved: '',
      weight_kg: '',
      tracking_id: '',
      dpd_tracking_number: '',
      payment_reference_number: '',
      value: '',
      note: '',
      recorded_by_id: meData?.id || '',
      is_promo: false,
      promo_packaging_fee: '',
      promo_doorstep_fee: '',
      per_kg_price: '',
      per_kg_currency: 'GBP',
      extra_charges: '',
      video_link: ''
    })
    setAmountNgn('')
    setAmountGbp('')
    setHasPackaging('NO')
    setHasDoorstepDelivery('NO')
    setIsCustomPricing(false)
    setCustomPerKgRate('')
    setCustomPerKgCurrency('GBP')
    setCustomPackagingFee('')
    setCustomDoorstepFee('')
    setCustomExchangeRate('')
    setActiveTab('shipment')
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData(prev => {
      const next = { ...prev, [name]: value }
      if (name === 'date' || name === 'shipment_date') {
        next.date = value
        next.shipment_date = value
      }
      if (name === 'dpd_tracking_number') {
        next.tracking_id = value
      }
      if (['weight_kg', 'discount_percentage', 'partner_name', 'partner_id', 'shipping_type', 'is_promo', 'promo_packaging_fee', 'promo_doorstep_fee', 'extra_charges'].includes(name)) {
        recalculateTotalAmount(
          hasPackaging,
          next.number_of_carton,
          hasDoorstepDelivery,
          next.weight_kg,
          next.discount_percentage,
          next.partner_id,
          next.partner_name,
          next.shipping_type,
          Boolean(next.is_promo),
          String(next.promo_packaging_fee ?? ''),
          String(next.promo_doorstep_fee ?? ''),
          next.extra_charges
        )
      }
      return next
    })
  }

  const formatContactAddress = (contact: Contact) => {
    const parts: string[] = []
    if (contact.address) parts.push(contact.address)
    if (contact.city && !contact.address?.toLowerCase().includes(contact.city.toLowerCase())) {
      parts.push(contact.city)
    }
    if (contact.state && !contact.address?.toLowerCase().includes(contact.state.toLowerCase())) {
      parts.push(contact.state)
    }
    if (contact.country && !contact.address?.toLowerCase().includes(contact.country.toLowerCase())) {
      parts.push(contact.country)
    }
    return parts.filter(Boolean).join(', ')
  }

  const handleSenderSelect = (contactId: string) => {
    const contact = contactsData?.find(c => c.id === contactId)
    if (contact) {
      const fullName = [contact.first_name, contact.last_name === '.' ? '' : contact.last_name].filter(Boolean).join(' ')
      const contactPhone = contact.phone || contact.whatsapp_number || ''
      const contactEmail = contact.email || ''
      const contactAddress = formatContactAddress(contact)

      setFormData(prev => ({
        ...prev,
        sender_id: contactId,
        sender_name: fullName,
        sender_phone: contactPhone,
        sender_email: contactEmail,
        sender_address: contactAddress
      }))
    } else {
      setFormData(prev => ({ ...prev, sender_id: '' }))
    }
  }

  const handleReceiverSelect = (contactId: string) => {
    const contact = contactsData?.find(c => c.id === contactId)
    if (contact) {
      const fullName = [contact.first_name, contact.last_name === '.' ? '' : contact.last_name].filter(Boolean).join(' ')
      const contactPhone = contact.phone || contact.whatsapp_number || ''
      const contactEmail = contact.email || ''
      const contactAddress = formatContactAddress(contact)

      setFormData(prev => ({
        ...prev,
        receiver_id: contactId,
        receiver_name: fullName,
        receiver_phone: contactPhone,
        receiver_email: contactEmail,
        receiver_address: contactAddress
      }))
    } else {
      setFormData(prev => ({ ...prev, receiver_id: '' }))
    }
  }

  const handlePartnerSelect = (partnerId: string) => {
    const partner = partnersList.find(p => p.id === partnerId)
    if (partner) {
      const fullName = [partner.first_name, partner.last_name === '.' ? '' : partner.last_name].filter(Boolean).join(' ')
      setFormData(prev => ({
        ...prev,
        partner_id: partnerId,
        partner_name: fullName
      }))
      recalculateTotalAmount(hasPackaging, formData.number_of_carton, hasDoorstepDelivery, undefined, undefined, partnerId, fullName)
    } else {
      setFormData(prev => ({ ...prev, partner_id: '', partner_name: '' }))
      recalculateTotalAmount(hasPackaging, formData.number_of_carton, hasDoorstepDelivery, undefined, undefined, '', '')
    }
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.receiver_name.trim()) {
      setFormError('Receiver Name is required.')
      setActiveTab('shipment')
      return
    }
    createShipmentMutation.mutate(formData)
  }

  // Helper badge renderers
  const getEscalationPriorityBadge = (priority: string) => {
    switch (priority) {
      case 'URGENT':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-500/10 text-red-400 border border-red-500/20"><AlertOctagon className="h-3 w-3" /> URGENT</span>
      case 'HIGH':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20"><AlertTriangle className="h-3 w-3" /> HIGH</span>
      case 'MEDIUM':
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-sky-500/10 text-sky-400 border border-sky-500/20">MEDIUM</span>
      default:
        return <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-zinc-800 text-zinc-400 border border-zinc-700">LOW</span>
    }
  }

  const getEscalationStatusBadge = (status: string) => {
    switch (status) {
      case 'OPEN':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-500/10 text-red-400 border border-red-500/20"><AlertCircle className="h-3 w-3" /> Open</span>
      case 'IN_PROGRESS':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20"><RefreshCw className="h-3 w-3" /> In Progress</span>
      case 'RESOLVED':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"><CheckCircle2 className="h-3 w-3" /> Resolved</span>
      case 'CLOSED':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-zinc-800 text-zinc-400 border border-zinc-700"><Check className="h-3 w-3" /> Closed</span>
      default:
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-zinc-800 text-zinc-400 border border-zinc-700">{status}</span>
    }
  }

  const getEscalationTypeLabel = (type: string) => {
    switch (type) {
      case 'DELAY': return 'Delay in Delivery'
      case 'DAMAGED_GOODS': return 'Damaged Goods'
      case 'MISSING_ITEM': return 'Missing Item'
      case 'BILLING_ISSUE': return 'Billing Issue'
      case 'CUSTOMS_HOLD': return 'Customs Hold'
      case 'WRONG_DELIVERY': return 'Wrong Delivery'
      default: return type || 'Other'
    }
  }

  const getStatusBadge = (status: string) => {

    switch (status) {
      case 'IN_TRANSIT':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/20"><Truck className="h-3 w-3" /> In Transit</span>
      case 'DELIVERED':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"><CheckCircle2 className="h-3 w-3" /> Delivered</span>
      case 'CUSTOMS_HOLD':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20"><AlertTriangle className="h-3 w-3" /> Customs Hold</span>
      case 'CANCELLED':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-500/10 text-red-400 border border-red-500/20"><X className="h-3 w-3" /> Cancelled</span>
      default:
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-zinc-800 text-zinc-300 border border-zinc-700"><Clock className="h-3 w-3" /> Pending</span>
    }
  }

  const getPaymentBadge = (status: string) => {
    switch (status) {
      case 'PAID':
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/10 text-emerald-400">Paid</span>
      case 'PARTIALLY_PAID':
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-500/10 text-amber-400">Partial</span>
      default:
        return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-red-500/10 text-red-400">Unpaid</span>
    }
  }

  const getShippingTypeBadge = (type?: string, isPromo?: boolean) => {
    return (
      <div className="flex flex-wrap items-center gap-1">
        {type === 'SEA' ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
            <Anchor className="h-3 w-3" /> Sea Shipping
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20">
            <Plane className="h-3 w-3" /> Air Freight
          </span>
        )}
        {isPromo && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-500/30 uppercase tracking-wider">
            <Tag className="h-2.5 w-2.5" /> PROMO
          </span>
        )}
      </div>
    )
  }

  // Table Columns Setup
  const columns = useMemo(() => [
    {
      accessorKey: 'invoice_number',
      header: 'Invoice Number',
      cell: (info: any) => (
        <div className="flex items-center gap-1.5 font-bold text-emerald-400 text-xs font-mono">
          <FileText className="h-3.5 w-3.5 flex-shrink-0" />
          <span>{info.getValue() || 'MINT-PENDING'}</span>
        </div>
      )
    },
    {
      id: 'parties',
      header: 'Receiver & Sender',
      cell: (info: any) => (
        <div className="space-y-1">
          <div className="font-semibold text-zinc-100 text-xs truncate flex items-center gap-1">
            <span className="text-emerald-400 font-bold">To:</span>
            <span>{info.row.original.receiver_name || 'N/A'}</span>
          </div>
          {info.row.original.sender_name && (
            <div className="text-[11px] text-zinc-400 font-medium truncate flex items-center gap-1">
              <span className="text-zinc-500">From:</span>
              <span>{info.row.original.sender_name}</span>
            </div>
          )}
          {info.row.original.receiver_phone && (
            <div className="text-[11px] text-zinc-400 flex items-center gap-1">
              <Phone className="h-3 w-3 text-zinc-500" />
              <span>{info.row.original.receiver_phone}</span>
            </div>
          )}
          {info.row.original.receiver_email && (
            <div className="text-[11px] text-zinc-500 flex items-center gap-1 truncate">
              <Mail className="h-3 w-3 text-zinc-500" />
              <span>{info.row.original.receiver_email}</span>
            </div>
          )}
        </div>
      )
    },
    {
      accessorKey: 'shipment_status',
      header: 'Status & Method',
      cell: (info: any) => (
        <div className="space-y-1">
          {getStatusBadge(info.getValue())}
          <div>{getShippingTypeBadge(info.row.original.shipping_type)}</div>
        </div>
      )
    },
    {
      id: 'amount',
      header: 'Amount & Currency',
      cell: (info: any) => {
        const amt = Number(info.row.original.amount) || 0
        const curr = info.row.original.currency || 'NGN'
        const discount = Number(info.row.original.discount_percentage) || 0
        return (
          <div className="space-y-1">
            <div className="font-bold text-zinc-200 text-xs flex items-center gap-1.5">
              <span>{curr} {amt.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              {discount > 0 && (
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-bold">
                  -{discount}%
                </span>
              )}
            </div>
            <div>{getPaymentBadge(info.row.original.payment_status)}</div>
          </div>
        )
      }
    },
    {
      id: 'packageDetails',
      header: 'Parcels & Weight',
      cell: (info: any) => (
        <div className="space-y-1 text-xs text-zinc-300">
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex items-center gap-1">
              <Tag className="h-3.5 w-3.5 text-emerald-400" />
              <span>{info.row.original.number_of_carton || 1} Parcel(s)</span>
            </div>
            {info.row.original.has_doorstep_delivery && (
              <span className="text-[10px] bg-sky-500/20 text-sky-300 border border-sky-500/40 px-1.5 py-0.5 rounded font-semibold flex items-center gap-0.5">
                <Truck className="h-2.5 w-2.5" /> Doorstep
              </span>
            )}
            {info.row.original.video_link && (
              <a
                href={info.row.original.video_link}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-[10px] bg-purple-500/20 text-purple-300 hover:text-purple-200 border border-purple-500/40 px-1.5 py-0.5 rounded font-semibold flex items-center gap-0.5 cursor-pointer"
              >
                <ExternalLink className="h-2.5 w-2.5" /> Video
              </a>
            )}
          </div>
          <div className="text-[11px] text-zinc-500">
            Weight: <span className="text-zinc-300 font-medium">{info.row.original.weight_kg || 0} kg</span>
            {info.row.original.packager && (
              <span className="ml-2 text-zinc-400 font-medium">| Packager: {info.row.original.packager}</span>
            )}
          </div>
        </div>
      )
    },
    {
      accessorKey: 'partner_name',
      header: 'Partner',
      cell: (info: any) => {
        const pName = info.getValue()
        if (!pName) return <span className="text-zinc-600 text-xs italic">-</span>
        return (
          <div className="flex items-center gap-1.5 text-xs text-indigo-400 font-medium">
            <Handshake className="h-3.5 w-3.5 flex-shrink-0" />
            <span className="truncate">{pName}</span>
          </div>
        )
      }
    },
    {
      id: 'dates',
      header: 'Dates (Created / Shipped)',
      cell: (info: any) => {
        const row = info.row.original
        const createdDate = row.created_at ? new Date(row.created_at).toLocaleDateString() : '-'
        const rawShipDate = row.shipment_date || row.date
        const shippedDate = rawShipDate ? (isNaN(new Date(rawShipDate).getTime()) ? rawShipDate : new Date(rawShipDate).toLocaleDateString()) : '-'
        return (
          <div className="space-y-0.5 text-xs">
            <div className="text-zinc-300 font-medium flex items-center gap-1">
              <span className="text-[10px] text-zinc-500 uppercase font-semibold">Created:</span>
              <span className="text-zinc-300 font-medium">{createdDate}</span>
            </div>
            <div className="text-emerald-400 font-medium flex items-center gap-1">
              <span className="text-[10px] text-zinc-500 uppercase font-semibold">Shipped:</span>
              <span className="text-emerald-300 font-bold">{shippedDate}</span>
            </div>
          </div>
        )
      }
    },
    {
      id: 'recorded_by',
      header: 'Created By',
      cell: (info: any) => {
        const rec = info.row.original.recorded_by
        const creatorName = rec
          ? ([rec.first_name, rec.last_name].filter(Boolean).join(' ').trim() || rec.email || '')
          : ''
        if (!creatorName) return <span className="text-zinc-600 text-xs italic">-</span>
        return (
          <div className="flex items-center gap-1.5 text-xs text-zinc-200 font-medium">
            <UserCheck className="h-3.5 w-3.5 text-emerald-400 flex-shrink-0" />
            <span className="truncate max-w-[140px]" title={creatorName}>{creatorName}</span>
          </div>
        )
      }
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: (info: any) => (
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation()
              handleViewShipmentInvoice(info.row.original, false)
            }}
            title="View Invoice"
            className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 rounded transition-colors cursor-pointer"
          >
            <FileText className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              handleViewShipmentInvoice(info.row.original, true)
            }}
            title="Download PDF"
            className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-sky-400 rounded transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              setSelectedShipmentForLabels(info.row.original)
              setIsThermalLabelModalOpen(true)
            }}
            title="Print Shipping Labels (Thermal)"
            className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-indigo-400 rounded transition-colors cursor-pointer"
          >
            <Printer className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              handleOpenEditShipmentModal(info.row.original)
            }}
            title="Edit Shipment"
            className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-amber-400 rounded transition-colors cursor-pointer"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              const trackingOrInv = info.row.original.invoice_number || info.row.original.tracking_id || 'this shipment'
              requestDeleteShipment(info.row.original.id, trackingOrInv)
            }}
            title="Delete Shipment"
            className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-red-400 rounded transition-colors cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )
    }
  ], [])

  const tableData = useMemo(() => {
    const raw = Array.isArray(shipmentsData) ? shipmentsData : []
    const term = searchTerm.trim().toLowerCase()
    if (!term) return raw

    return raw.filter((s) => {
      const inv = (s.invoice_number || '').toLowerCase()
      const trk = (s.tracking_id || '').toLowerCase()
      const snd = (s.sender_name || `${s.sender?.first_name || ''} ${s.sender?.last_name || ''}`).toLowerCase()
      const rec = (s.receiver_name || `${s.receiver?.first_name || ''} ${s.receiver?.last_name || ''}`).toLowerCase()
      const sndPhone = (s.sender_phone || s.sender?.phone || '').toLowerCase()
      const recPhone = (s.receiver_phone || s.receiver?.phone || '').toLowerCase()
      const sndEmail = (s.sender_email || s.sender?.email || '').toLowerCase()
      const recEmail = (s.receiver_email || s.receiver?.email || '').toLowerCase()
      const partner = (s.partner_name || `${s.partner?.first_name || ''} ${s.partner?.last_name || ''}`).toLowerCase()
      const packager = (s.packager || '').toLowerCase()
      const creator = (`${s.recorded_by?.first_name || ''} ${s.recorded_by?.last_name || ''} ${s.recorded_by?.email || ''}`).toLowerCase()
      const status = (s.shipment_status || '').toLowerCase()
      const payment = (s.payment_status || '').toLowerCase()
      const type = (s.shipping_type || '').toLowerCase()
      const dateStr = (s.shipment_date || s.date || '').toLowerCase()
      const createdStr = s.created_at ? new Date(s.created_at).toLocaleDateString().toLowerCase() : ''
      const shippedStr = s.shipment_date ? new Date(s.shipment_date).toLocaleDateString().toLowerCase() : ''
      const cartonStr = String(s.number_of_carton || '')

      if (
        inv.includes(term) ||
        trk.includes(term) ||
        snd.includes(term) ||
        rec.includes(term) ||
        sndPhone.includes(term) ||
        recPhone.includes(term) ||
        sndEmail.includes(term) ||
        recEmail.includes(term) ||
        partner.includes(term) ||
        packager.includes(term) ||
        creator.includes(term) ||
        status.includes(term) ||
        payment.includes(term) ||
        type.includes(term) ||
        dateStr.includes(term) ||
        createdStr.includes(term) ||
        shippedStr.includes(term) ||
        cartonStr === term
      ) {
        return true
      }

      const tokens = term.split(/\s+/).filter(Boolean)
      if (tokens.length > 1) {
        return tokens.every(t =>
          inv.includes(t) || trk.includes(t) || snd.includes(t) || rec.includes(t) ||
          partner.includes(t) || packager.includes(t) || creator.includes(t) || status.includes(t)
        )
      }
      return false
    })
  }, [shipmentsData, searchTerm])

  const table = useReactTable({
    data: tableData,
    columns,
    getCoreRowModel: getCoreRowModel()
  })

  // Escalation Columns Setup
  const escalationColumns = useMemo(() => [
    {
      accessorKey: 'date',
      header: 'Date',
      cell: (info: any) => {
        const val = info.getValue()
        if (!val) return <span className="text-xs text-zinc-500">-</span>
        return <span className="text-xs text-zinc-300 font-medium">{val}</span>
      }
    },
    {
      id: 'shipment',
      header: 'Escalating For',
      cell: (info: any) => {
        const sh = info.row.original.shipment
        if (!sh) return <span className="text-xs text-zinc-500 italic">Unlinked Shipment</span>
        return (
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-emerald-400 flex items-center gap-1 font-mono">
              <FileText className="h-3.5 w-3.5" />
              <span>{sh.invoice_number || sh.tracking_id}</span>
            </div>
            {sh.receiver_name && <div className="text-[11px] text-zinc-400">To: {sh.receiver_name}</div>}
          </div>
        )
      }
    },
    {
      id: 'customer',
      header: 'Customer / Partner',
      cell: (info: any) => {
        const cName = info.row.original.customer_name || (info.row.original.customer ? `${info.row.original.customer.first_name} ${info.row.original.customer.last_name || ''}` : 'N/A')
        return (
          <div className="font-semibold text-zinc-200 text-xs flex items-center gap-1.5">
            <UserIcon className="h-3.5 w-3.5 text-zinc-500 flex-shrink-0" />
            <span className="truncate">{cName}</span>
          </div>
        )
      }
    },
    {
      accessorKey: 'escalation_type',
      header: 'Escalation Type',
      cell: (info: any) => (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 font-medium">
          <Tag className="h-3 w-3 text-amber-400" />
          {getEscalationTypeLabel(info.getValue())}
        </span>
      )
    },
    {
      accessorKey: 'priority',
      header: 'Priority',
      cell: (info: any) => getEscalationPriorityBadge(info.getValue())
    },
    {
      accessorKey: 'complaint_summary',
      header: 'Complaint Summary',
      cell: (info: any) => (
        <p className="text-xs text-zinc-300 line-clamp-2 max-w-xs" title={info.getValue()}>
          {info.getValue()}
        </p>
      )
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: (info: any) => getEscalationStatusBadge(info.getValue())
    },
    {
      id: 'escalation_to',
      header: 'Escalated To',
      cell: (info: any) => {
        const admin = info.row.original.escalation_to
        if (!admin) return <span className="text-xs text-zinc-600 italic">Unassigned</span>
        return (
          <div className="flex items-center gap-1.5 text-xs text-indigo-300">
            <div className="h-5 w-5 rounded-full bg-indigo-500/20 text-indigo-300 flex items-center justify-center font-bold text-[10px]">
              {admin.first_name?.[0] || 'A'}
            </div>
            <span>{admin.first_name} {admin.last_name || ''}</span>
          </div>
        )
      }
    },
    {
      id: 'created_by',
      header: 'Created By',
      cell: (info: any) => {
        const creator = info.row.original.created_by
        const creatorName = creator
          ? ([creator.first_name, creator.last_name].filter(Boolean).join(' ').trim() || creator.email || '')
          : ''
        if (!creatorName) return <span className="text-zinc-600 text-xs italic">-</span>
        return (
          <div className="flex items-center gap-1.5 text-xs text-zinc-200 font-medium">
            <UserCheck className="h-3.5 w-3.5 text-emerald-400 flex-shrink-0" />
            <span className="truncate max-w-[140px]" title={creatorName}>{creatorName}</span>
          </div>
        )
      }
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: (info: any) => (
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation()
              handleOpenEditEscalationModal(info.row.original)
            }}
            title="Edit Escalation"
            className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-amber-400 rounded transition-colors cursor-pointer"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              const identifier = info.row.original.customer_name || info.row.original.complaint_summary || 'this record'
              requestDeleteEscalation(info.row.original.id, identifier)
            }}
            title="Delete Escalation"
            className="p-1 hover:bg-zinc-800 text-zinc-400 hover:text-red-400 rounded transition-colors cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )
    }
  ], [])

  const escalationTableData = useMemo(() => {
    const raw = Array.isArray(escalationsData) ? escalationsData : []
    const term = escalationSearchTerm.trim().toLowerCase()
    if (!term) return raw

    return raw.filter((esc) => {
      const cust = (esc.customer_name || '').toLowerCase()
      const summary = (esc.complaint_summary || '').toLowerCase()
      const internal = (esc.internal || '').toLowerCase()
      const res = (esc.resolution || '').toLowerCase()
      const trk = (esc.shipment?.tracking_id || esc.shipment?.invoice_number || '').toLowerCase()
      const creator = (`${esc.created_by?.first_name || ''} ${esc.created_by?.last_name || ''} ${esc.created_by?.email || ''}`).toLowerCase()
      const type = (esc.escalation_type || '').toLowerCase()
      const priority = (esc.priority || '').toLowerCase()
      const status = (esc.status || '').toLowerCase()

      if (
        cust.includes(term) ||
        summary.includes(term) ||
        internal.includes(term) ||
        res.includes(term) ||
        trk.includes(term) ||
        creator.includes(term) ||
        type.includes(term) ||
        priority.includes(term) ||
        status.includes(term)
      ) {
        return true
      }

      const tokens = term.split(/\s+/).filter(Boolean)
      if (tokens.length > 1) {
        return tokens.every(t =>
          cust.includes(t) || summary.includes(t) || trk.includes(t) || creator.includes(t) || type.includes(t) || status.includes(t)
        )
      }
      return false
    })
  }, [escalationsData, escalationSearchTerm])

  const escalationTable = useReactTable({
    data: escalationTableData,
    columns: escalationColumns,
    getCoreRowModel: getCoreRowModel()
  })


  return (
    <>
      <div className="space-y-6 print:hidden">
      {/* Workspace Header & Navigation Tabs */}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-900 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <Truck className="h-6 w-6 text-emerald-400" />
            Shipment Management
          </h1>
          <p className="text-zinc-400 text-sm mt-1">Create, track, escalate and resolve parcel shipments and customer complaints</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="flex w-full sm:w-auto items-center justify-center bg-zinc-950 p-1 rounded-xl border border-zinc-800">
            <button
              onClick={() => setWorkspaceTab('shipments')}
              className={`flex-1 sm:flex-initial justify-center px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                workspaceTab === 'shipments'
                  ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/20'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Package className="h-4 w-4" /> All Shipments
            </button>
            <button
              onClick={() => setWorkspaceTab('escalations')}
              className={`flex-1 sm:flex-initial justify-center px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                workspaceTab === 'escalations'
                  ? 'bg-red-600 text-white shadow-lg shadow-red-600/20'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ShieldAlert className="h-4 w-4" /> Escalations & Complaints
              {escalationMetrics.open > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white/20 text-white font-black">
                  {escalationMetrics.open}
                </span>
              )}
            </button>
          </div>

          {workspaceTab === 'shipments' ? (
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
              <button
                onClick={() => window.open('/manifest', '_blank')}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-3.5 py-2 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                title="Open Daily Shipment Manifest Portal"
              >
                <FileText className="h-4 w-4 text-indigo-400" /> Daily Manifest Portal
              </button>
              <button
                onClick={() => {
                  resetForm()
                  setFormError('')
                  setIsModalOpen(true)
                }}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-all shadow-lg shadow-emerald-600/20 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" /> Create Shipment
              </button>
            </div>
          ) : (
            <button
              onClick={() => {
                resetEscalationForm()
                setEscalationFormError('')
                setIsEscalationModalOpen(true)
              }}
              className="flex items-center justify-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-bold transition-all shadow-lg shadow-red-600/20 cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Log Escalation
            </button>
          )}
        </div>
      </div>

      {workspaceTab === 'escalations' ? (
        <div className="space-y-6">
          {/* ESCALATIONS METRICS BANNER */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-zinc-950/60 border border-zinc-900 rounded-xl p-4 flex items-center justify-between">
              <div>
                <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider block">Total Escalations</span>
                <span className="text-2xl font-black text-white mt-1 block">{escalationMetrics.total}</span>
              </div>
              <div className="h-10 w-10 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300">
                <ShieldAlert className="h-5 w-5" />
              </div>
            </div>

            <div className="bg-zinc-950/60 border border-zinc-900 rounded-xl p-4 flex items-center justify-between">
              <div>
                <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider block">Open / In Progress</span>
                <span className="text-2xl font-black text-amber-400 mt-1 block">{escalationMetrics.open}</span>
              </div>
              <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                <AlertCircle className="h-5 w-5" />
              </div>
            </div>

            <div className="bg-zinc-950/60 border border-zinc-900 rounded-xl p-4 flex items-center justify-between">
              <div>
                <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider block">Urgent / High Priority</span>
                <span className="text-2xl font-black text-red-400 mt-1 block">{escalationMetrics.urgent}</span>
              </div>
              <div className="h-10 w-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
                <AlertOctagon className="h-5 w-5" />
              </div>
            </div>

            <div className="bg-zinc-950/60 border border-zinc-900 rounded-xl p-4 flex items-center justify-between">
              <div>
                <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider block">Resolved Escalations</span>
                <span className="text-2xl font-black text-emerald-400 mt-1 block">{escalationMetrics.resolved}</span>
              </div>
              <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>
          </div>

          {/* ESCALATION FILTER TOOLBAR */}
          <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-zinc-500" />
              <input
                type="text"
                placeholder="Search complaint, customer, tracking ID..."
                value={escalationSearchTerm}
                onChange={(e) => setEscalationSearchTerm(e.target.value)}
                className="w-full bg-zinc-950 pl-10 pr-9 py-2 rounded-lg border border-zinc-900 focus:border-red-600 focus:outline-none text-sm text-zinc-200 placeholder-zinc-500"
              />
              {escalationSearchTerm && (
                <button
                  type="button"
                  onClick={() => setEscalationSearchTerm('')}
                  className="absolute right-3 top-2.5 text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                  title="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
              {/* Type Filter */}
              <div className="flex items-center gap-1.5 bg-zinc-950 px-3 py-2 rounded-lg border border-zinc-900 text-xs">
                <Tag className="h-4 w-4 text-zinc-500" />
                <span className="text-zinc-400 font-medium">Type:</span>
                <select
                  value={escalationTypeFilter}
                  onChange={(e) => setEscalationTypeFilter(e.target.value)}
                  className="bg-transparent text-zinc-200 border-none outline-none focus:ring-0 cursor-pointer font-semibold"
                >
                  <option value="" className="bg-zinc-950">All Types</option>
                  <option value="DELAY" className="bg-zinc-950">Delay in Delivery</option>
                  <option value="DAMAGED_GOODS" className="bg-zinc-950">Damaged Goods</option>
                  <option value="MISSING_ITEM" className="bg-zinc-950">Missing Item</option>
                  <option value="BILLING_ISSUE" className="bg-zinc-950">Billing Issue</option>
                  <option value="CUSTOMS_HOLD" className="bg-zinc-950">Customs Hold</option>
                  <option value="WRONG_DELIVERY" className="bg-zinc-950">Wrong Delivery</option>
                  <option value="OTHER" className="bg-zinc-950">Other</option>
                </select>
              </div>

              {/* Priority Filter */}
              <div className="flex items-center gap-1.5 bg-zinc-950 px-3 py-2 rounded-lg border border-zinc-900 text-xs">
                <AlertOctagon className="h-4 w-4 text-zinc-500" />
                <span className="text-zinc-400 font-medium">Priority:</span>
                <select
                  value={escalationPriorityFilter}
                  onChange={(e) => setEscalationPriorityFilter(e.target.value)}
                  className="bg-transparent text-zinc-200 border-none outline-none focus:ring-0 cursor-pointer font-semibold"
                >
                  <option value="" className="bg-zinc-950">All Priorities</option>
                  <option value="URGENT" className="bg-zinc-950">Urgent</option>
                  <option value="HIGH" className="bg-zinc-950">High</option>
                  <option value="MEDIUM" className="bg-zinc-950">Medium</option>
                  <option value="LOW" className="bg-zinc-950">Low</option>
                </select>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1.5 bg-zinc-950 px-3 py-2 rounded-lg border border-zinc-900 text-xs">
                <Clock className="h-4 w-4 text-zinc-500" />
                <span className="text-zinc-400 font-medium">Status:</span>
                <select
                  value={escalationStatusFilter}
                  onChange={(e) => setEscalationStatusFilter(e.target.value)}
                  className="bg-transparent text-zinc-200 border-none outline-none focus:ring-0 cursor-pointer font-semibold"
                >
                  <option value="" className="bg-zinc-950">All Statuses</option>
                  <option value="OPEN" className="bg-zinc-950">Open</option>
                  <option value="IN_PROGRESS" className="bg-zinc-950">In Progress</option>
                  <option value="RESOLVED" className="bg-zinc-950">Resolved</option>
                  <option value="CLOSED" className="bg-zinc-950">Closed</option>
                </select>
              </div>

              {(escalationSearchTerm || escalationTypeFilter || escalationPriorityFilter || escalationStatusFilter) && (
                <button
                  onClick={() => {
                    setEscalationSearchTerm('')
                    setEscalationTypeFilter('')
                    setEscalationPriorityFilter('')
                    setEscalationStatusFilter('')
                  }}
                  className="flex items-center gap-1 text-xs text-red-400 hover:text-red-300 transition-colors"
                >
                  <X className="h-3.5 w-3.5" /> Clear Filters
                </button>
              )}
            </div>
          </div>

          {/* ESCALATIONS TABLE */}
          <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl overflow-hidden shadow-xl">
            {isEscalationsLoading ? (
              <div className="py-20 text-center text-zinc-400 flex flex-col items-center gap-2">
                <div className="h-6 w-6 rounded-full border-2 border-red-500 border-t-transparent animate-spin"></div>
                <span className="text-xs">Loading shipment escalations...</span>
              </div>
            ) : isEscalationsError ? (
              <div className="py-20 text-center text-red-400 flex items-center justify-center gap-2">
                <AlertCircle className="h-5 w-5" />
                <span className="text-xs">Failed to fetch shipment escalations.</span>
              </div>
            ) : escalationTableData.length === 0 ? (
              <div className="py-20 text-center text-zinc-500 flex flex-col items-center justify-center gap-2">
                <ShieldAlert className="h-10 w-10 text-zinc-700" />
                <p className="text-semibold text-sm text-zinc-300">No shipment escalations recorded</p>
                <p className="text-xs text-zinc-500">Click "+ Log Escalation" to record a customer complaint or issue</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    {escalationTable.getHeaderGroups().map((hg: any) => (
                      <tr key={hg.id} className="border-b border-zinc-900 bg-zinc-950/80">
                        {hg.headers.map((h: any) => (
                          <th key={h.id} className="px-6 py-3 font-semibold text-zinc-400 text-xs uppercase tracking-wider">
                            {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody className="divide-y divide-zinc-900/60">
                    {escalationTable.getRowModel().rows.map((row: any) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setSelectedEscalation(row.original)
                          setIsEscalationDrawerOpen(true)
                        }}
                        className="hover:bg-zinc-900/40 transition-colors cursor-pointer"
                      >
                        {row.getVisibleCells().map((c: any) => (
                          <td key={c.id} className="px-6 py-4 whitespace-nowrap text-zinc-300">
                            {flexRender(c.column.columnDef.cell, c.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* METRICS CARDS BANNER */}
          <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-4' : 'sm:grid-cols-2'} gap-4`}>
            {isAdmin && (
              <div className="bg-zinc-950/60 border border-zinc-900 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider block">Total Shipments</span>
                  <span className="text-2xl font-black text-white mt-1 block">{metrics.total}</span>
                </div>
                <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <Package className="h-5 w-5" />
                </div>
              </div>
            )}

            <div className="bg-zinc-950/60 border border-zinc-900 rounded-xl p-4 flex items-center justify-between">
              <div>
                <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider block">In Transit</span>
                <span className="text-2xl font-black text-sky-400 mt-1 block">{metrics.inTransit}</span>
              </div>
              <div className="h-10 w-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
                <Truck className="h-5 w-5" />
              </div>
            </div>

            <div className="bg-zinc-950/60 border border-zinc-900 rounded-xl p-4 flex items-center justify-between">
              <div>
                <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider block">Delivered</span>
                <span className="text-2xl font-black text-emerald-400 mt-1 block">{metrics.delivered}</span>
              </div>
              <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                <CheckCircle2 className="h-5 w-5" />
              </div>
            </div>

            {isAdmin && (
              <div className="bg-zinc-950/60 border border-zinc-900 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider block">Total Revenue</span>
                  <span className="text-2xl font-black text-emerald-400 mt-1 block">
                    NGN {metrics.totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <DollarSign className="h-5 w-5" />
                </div>
              </div>
            )}
          </div>

          {/* 24-HOUR STAFF SHIPMENT CREATION LEADERBOARD (Visible to Admins Only) */}
          {isAdmin && (
            <div className="bg-black border border-yellow-500/30 rounded-2xl p-5 shadow-2xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-yellow-500/20 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-yellow-500/10 border border-yellow-500/30 rounded-xl text-yellow-400">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      Daily Staff Shipment Creation Tracker
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-yellow-400/10 text-yellow-400 border border-yellow-500/30">
                        Resets 8:00 AM
                      </span>
                    </h3>
                    <p className="text-xs text-white mt-0.5">
                      Shipment creation count per staff or manager • <span className="text-yellow-300 font-bold">Resets daily at 8:00 AM</span> (Cycle started: <span className="text-emerald-400 font-semibold">{staffDailyMetrics.cutoffLabel}</span>)
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 bg-black px-3.5 py-1.5 rounded-xl border border-emerald-500/40 text-xs text-white self-start sm:self-auto font-mono shadow-inner">
                  <Clock className="h-3.5 w-3.5 text-yellow-400 animate-pulse" />
                  <span>Total Created Today: <strong className="text-emerald-400 text-sm font-black">{staffDailyMetrics.totalToday}</strong></span>
                </div>
              </div>

              {staffDailyMetrics.leaderboard.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {staffDailyMetrics.leaderboard.map((item, idx) => (
                    <div 
                      key={idx} 
                      className="bg-black border border-zinc-800 hover:border-yellow-400/60 rounded-xl p-3.5 flex items-center justify-between transition-all group shadow-md"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-9 w-9 rounded-full bg-yellow-400/10 border border-yellow-400/30 text-yellow-400 font-black text-xs flex items-center justify-center flex-shrink-0 group-hover:scale-105 transition-transform">
                          {(item.name || '').split(' ').filter(Boolean).map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'ST'}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate" title={item.name}>
                            {item.name}
                          </div>
                          {item.role && (
                            <span className="text-[10px] uppercase font-bold text-yellow-400/90 block truncate">
                              {item.role}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0 ml-2">
                        <span className="text-xl font-black text-emerald-400 block leading-tight font-mono">
                          {item.count}
                        </span>
                        <span className="text-[10px] text-white font-medium">
                          {item.count === 1 ? 'shipment' : 'shipments'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-black border border-dashed border-yellow-500/30 rounded-xl p-4 text-center">
                  <p className="text-xs text-white">
                    No shipments created yet since <span className="text-emerald-400 font-bold">{staffDailyMetrics.cutoffLabel}</span>. Counts update automatically in real-time as staff create shipments.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* FILTER TOOLBAR */}
          <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
            {/* Search */}
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-2.5 h-4.5 w-4.5 text-zinc-500" />
              <input
                type="text"
                placeholder="Search by name, date, invoice #, tracking ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-zinc-950 pl-10 pr-9 py-2 rounded-lg border border-zinc-900 focus:border-emerald-600 focus:outline-none text-sm text-zinc-200 placeholder-zinc-500"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-2.5 text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                  title="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Filter Dropdowns */}
            <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
              {/* Shipment Status */}
              <div className="flex items-center gap-1.5 bg-zinc-950 px-3 py-2 rounded-lg border border-zinc-900 text-xs">
                <Truck className="h-4 w-4 text-zinc-500" />
                <span className="text-zinc-400 font-medium">Status:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="bg-transparent text-zinc-200 border-none outline-none focus:ring-0 cursor-pointer font-semibold"
                >
                  <option value="" className="bg-zinc-950">All Statuses</option>
                  <option value="PENDING" className="bg-zinc-950">Pending</option>
                  <option value="IN_TRANSIT" className="bg-zinc-950">In Transit</option>
                  <option value="DELIVERED" className="bg-zinc-950">Delivered</option>
                  <option value="CUSTOMS_HOLD" className="bg-zinc-950">Customs Hold</option>
                  <option value="CANCELLED" className="bg-zinc-950">Cancelled</option>
                </select>
              </div>

              {/* Payment Status */}
              <div className="flex items-center gap-1.5 bg-zinc-950 px-3 py-2 rounded-lg border border-zinc-900 text-xs">
                <DollarSign className="h-4 w-4 text-zinc-500" />
                <span className="text-zinc-400 font-medium">Payment:</span>
                <select
                  value={paymentFilter}
                  onChange={(e) => setPaymentFilter(e.target.value)}
                  className="bg-transparent text-zinc-200 border-none outline-none focus:ring-0 cursor-pointer font-semibold"
                >
                  <option value="" className="bg-zinc-950">All Payments</option>
                  <option value="UNPAID" className="bg-zinc-950">Unpaid</option>
                  <option value="PARTIALLY_PAID" className="bg-zinc-950">Partially Paid</option>
                  <option value="PAID" className="bg-zinc-950">Paid</option>
                </select>
              </div>

              {(searchTerm || statusFilter || paymentFilter) && (
                <button
                  onClick={() => {
                    setSearchTerm('')
                    setStatusFilter('')
                    setPaymentFilter('')
                  }}
                  className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
                >
                  <X className="h-3.5 w-3.5" /> Clear Filters
                </button>
              )}
            </div>
          </div>

          {/* SHIPMENTS TABLE */}
          <div className="bg-zinc-950/40 border border-zinc-900 rounded-xl overflow-hidden shadow-xl">
            {isLoading ? (
              <div className="py-20 text-center text-zinc-400 flex flex-col items-center gap-2">
                <div className="h-6 w-6 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin"></div>
                <span className="text-xs">Loading shipments directory...</span>
              </div>
            ) : isError ? (
              <div className="py-20 text-center text-red-400 flex items-center justify-center gap-2">
                <AlertCircle className="h-5 w-5" />
                <span className="text-xs">Failed to fetch shipments. Please check backend API.</span>
              </div>
            ) : tableData.length === 0 ? (
              <div className="py-20 text-center text-zinc-500 flex flex-col items-center justify-center gap-2">
                <Truck className="h-10 w-10 text-zinc-700" />
                <p className="text-semibold text-sm text-zinc-300">No shipments found</p>
                <p className="text-xs text-zinc-500">Click "+ Create Shipment" to register a new shipment</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    {table.getHeaderGroups().map((hg: any) => (
                      <tr key={hg.id} className="border-b border-zinc-900 bg-zinc-950/80">
                        {hg.headers.map((h: any) => (
                          <th key={h.id} className="px-6 py-3 font-semibold text-zinc-400 text-xs uppercase tracking-wider">
                            {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody className="divide-y divide-zinc-900/60">
                    {table.getRowModel().rows.map((row: any) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setSelectedShipment(row.original)
                          setIsDetailDrawerOpen(true)
                        }}
                        className="hover:bg-zinc-900/40 transition-colors cursor-pointer"
                      >
                        {row.getVisibleCells().map((c: any) => (
                          <td key={c.id} className="px-6 py-4 whitespace-nowrap text-zinc-300">
                            {flexRender(c.column.columnDef.cell, c.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}


      {/* CREATE SHIPMENT MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-md bg-black/75 p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-zinc-900 flex justify-between items-center bg-zinc-900/40">
              <div className="flex items-center gap-2">
                <Truck className="h-5 w-5 text-emerald-400" />
                <h3 className="text-md font-bold text-white">Create New Shipment</h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Navigation Tabs */}
            <div className="flex border-b border-zinc-900 bg-zinc-950 px-6 pt-2 gap-4 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab('shipment')}
                className={`pb-3 border-b-2 transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'shipment'
                    ? 'border-emerald-500 text-emerald-400'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <FileText className="h-4 w-4" /> 1. Shipment Information
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('package')}
                className={`pb-3 border-b-2 transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'package'
                    ? 'border-emerald-500 text-emerald-400'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Package className="h-4 w-4" /> 2. Package Details
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleFormSubmit} className="p-6 space-y-4 flex-1 overflow-y-auto max-h-[75vh]">
              {formError && (
                <div className="bg-red-500/10 border border-red-500/20 p-3 rounded-lg text-red-400 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4.5 w-4.5 flex-shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* TAB 1: SHIPMENT DETAILS */}
              {activeTab === 'shipment' && (
                <div className="space-y-5">
                  {/* SENDER SECTION */}
                  <div className="bg-zinc-900/60 p-4 rounded-xl border border-zinc-800 space-y-3">
                    <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                      <UserIcon className="h-4 w-4 text-emerald-400" /> Sender Information (Origin)
                    </h4>
                    <ContactSearchCombobox
                      label="Sender Contact / Search"
                      sublabel="Auto-saves to Contacts if typed"
                      placeholder="Type name, phone, or email to search sender..."
                      contacts={contactsData}
                      selectedContactId={formData.sender_id}
                      onSelect={handleSenderSelect}
                      onClear={() => handleSenderSelect('')}
                    />
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-400 font-semibold">Sender Name *</label>
                      <input
                        type="text"
                        name="sender_name"
                        value={formData.sender_name}
                        onChange={handleInputChange}
                        placeholder="Sender Full Name *"
                        className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-zinc-500" /> Sender Phone
                        </label>
                        <input
                          type="text"
                          name="sender_phone"
                          value={formData.sender_phone}
                          onChange={handleInputChange}
                          placeholder="+234 801 234 5678"
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5 text-zinc-500" /> Sender Email
                        </label>
                        <input
                          type="email"
                          name="sender_email"
                          value={formData.sender_email}
                          onChange={handleInputChange}
                          placeholder="sender@email.com"
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-400 font-semibold flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-zinc-500" /> Sender Address
                      </label>
                      <textarea
                        name="sender_address"
                        value={formData.sender_address}
                        onChange={handleInputChange}
                        rows={2}
                        placeholder="Sender street address, City, State, Country..."
                        className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>
                  </div>

                  {/* RECEIVER SECTION */}
                  <div className="bg-zinc-900/60 p-4 rounded-xl border border-zinc-800 space-y-3">
                    <h4 className="text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                      <UserIcon className="h-4 w-4 text-emerald-400" /> Receiver Information (Destination)
                    </h4>
                    <ContactSearchCombobox
                      label="Receiver Contact / Search"
                      sublabel="Auto-saves to Contacts if typed"
                      placeholder="Type name, phone, or email to search receiver..."
                      contacts={contactsData}
                      selectedContactId={formData.receiver_id}
                      onSelect={handleReceiverSelect}
                      onClear={() => handleReceiverSelect('')}
                    />
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-400 font-semibold">Receiver Name *</label>
                      <input
                        type="text"
                        name="receiver_name"
                        value={formData.receiver_name}
                        onChange={handleInputChange}
                        placeholder="Receiver Full Name *"
                        required
                        className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-zinc-500" /> Receiver Phone
                        </label>
                        <input
                          type="text"
                          name="receiver_phone"
                          value={formData.receiver_phone}
                          onChange={handleInputChange}
                          placeholder="+234 801 234 5678"
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5 text-zinc-500" /> Receiver Email
                        </label>
                        <input
                          type="email"
                          name="receiver_email"
                          value={formData.receiver_email}
                          onChange={handleInputChange}
                          placeholder="receiver@email.com"
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-400 font-semibold flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-emerald-400" /> Receiver Address
                      </label>
                      <textarea
                        name="receiver_address"
                        value={formData.receiver_address}
                        onChange={handleInputChange}
                        rows={2}
                        placeholder="Receiver street address, City, State, Country..."
                        className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>
                  </div>

                  {/* Date, Shipping Type & Shipment Status */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-emerald-400" /> Shipment Date
                      </label>
                      <input
                        type="date"
                        name="shipment_date"
                        value={formData.shipment_date || formData.date}
                        onChange={(e) => {
                          const val = e.target.value
                          setFormData(prev => ({ ...prev, shipment_date: val, date: val }))
                        }}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-medium"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        {formData.shipping_type === 'SEA' ? <Anchor className="h-3.5 w-3.5 text-cyan-400" /> : <Plane className="h-3.5 w-3.5 text-purple-400" />} Shipping Method
                      </label>
                      <select
                        name="shipping_type"
                        value={formData.shipping_type}
                        onChange={handleInputChange}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-medium"
                      >
                        <option value="AIR" className="bg-zinc-950 text-purple-300">✈️ Air Freight</option>
                        <option value="SEA" className="bg-zinc-950 text-cyan-300">🚢 Sea Shipping</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Truck className="h-3.5 w-3.5 text-emerald-400" /> Shipment Status
                      </label>
                      <select
                        name="shipment_status"
                        value={formData.shipment_status}
                        onChange={handleInputChange}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                      >
                        <option value="PENDING" className="bg-zinc-950">Pending</option>
                        <option value="IN_TRANSIT" className="bg-zinc-950">In Transit</option>
                        <option value="DELIVERED" className="bg-zinc-950">Delivered</option>
                        <option value="CUSTOMS_HOLD" className="bg-zinc-950">Customs Hold</option>
                        <option value="CANCELLED" className="bg-zinc-950">Cancelled</option>
                      </select>
                    </div>
                  </div>

                  {/* Parcel (number input), Packaging (dropdown), Doorstep Delivery & Payment Status */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Package className="h-3.5 w-3.5 text-emerald-400" /> Parcel
                      </label>
                      <input
                        type="number"
                        name="number_of_carton"
                        value={formData.number_of_carton}
                        onChange={(e) => handleParcelCountChange(e.target.value)}
                        placeholder="1"
                        min="1"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 font-medium"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Package className="h-3.5 w-3.5 text-purple-400" /> Packaging
                      </label>
                      <select
                        value={hasPackaging}
                        onChange={(e) => handleHasPackagingToggle(e.target.value as 'YES' | 'NO')}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-purple-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-medium"
                      >
                        <option value="NO" className="bg-zinc-950">No</option>
                        <option value="YES" className="bg-zinc-950">Yes</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Truck className="h-3.5 w-3.5 text-sky-400" /> Doorstep Delivery?
                      </label>
                      <select
                        value={hasDoorstepDelivery}
                        onChange={(e) => handleHasDoorstepToggle(e.target.value as 'YES' | 'NO')}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-sky-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-medium"
                      >
                        <option value="NO" className="bg-zinc-950">No</option>
                        <option value="YES" className="bg-zinc-950">Yes</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Payment Status</label>
                      <select
                        name="payment_status"
                        value={formData.payment_status}
                        onChange={handleInputChange}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                      >
                        <option value="UNPAID" className="bg-zinc-950">Unpaid</option>
                        <option value="PARTIALLY_PAID" className="bg-zinc-950">Partially Paid</option>
                        <option value="PAID" className="bg-zinc-950">Paid</option>
                      </select>
                    </div>
                  </div>

                  {/* Video Link, Promo Toggle & Packager */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-zinc-900/50 p-3 rounded-xl border border-zinc-800/80">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <ExternalLink className="h-3.5 w-3.5 text-sky-400" /> Video Link <span className="text-zinc-500 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="url"
                        name="video_link"
                        value={formData.video_link}
                        onChange={handleInputChange}
                        placeholder="https://... (optional)"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-sky-500 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-purple-300 font-semibold flex items-center gap-1">
                        <Tag className="h-3.5 w-3.5 text-purple-400" /> Promo Pricing?
                      </label>
                      <select
                        value={formData.is_promo ? 'YES' : 'NO'}
                        onChange={(e) => handlePromoToggle(e.target.value as 'YES' | 'NO')}
                        className="w-full bg-zinc-900 border border-purple-500/40 focus:border-purple-500 focus:outline-none rounded-lg p-2.5 text-sm text-purple-300 cursor-pointer font-bold"
                      >
                        <option value="NO" className="bg-zinc-950">No (Standard Rate)</option>
                        <option value="YES" className="bg-zinc-950">Yes (Promo Rate)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <UserIcon className="h-3.5 w-3.5 text-indigo-400" /> Packager
                      </label>
                      <input
                        type="text"
                        name="packager"
                        value={formData.packager}
                        onChange={handleInputChange}
                        placeholder="Type packager name manually..."
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-indigo-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-medium"
                      />
                    </div>
                  </div>

                  {/* Manual Promo Fee Overrides when Promo Pricing is active */}
                  {formData.is_promo && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-black text-white p-4 rounded-xl border border-zinc-700 shadow-xl">
                      <div className="space-y-1.5">
                        <label className="text-xs text-white font-bold flex items-center gap-1.5 uppercase tracking-wider">
                          <Package className="h-3.5 w-3.5 text-amber-400" /> Promo Packaging Fee (₦ NGN)
                        </label>
                        <input
                          ref={createPromoPkgRef}
                          autoFocus
                          type="text"
                          inputMode="decimal"
                          name="promo_packaging_fee"
                          value={formData.promo_packaging_fee ?? ''}
                          onChange={handleInputChange}
                          onFocus={(e) => e.target.select()}
                          placeholder={`Std: ₦${((parseInt(formData.number_of_carton) || 0) * orgParcelRate).toLocaleString()}`}
                          className="w-full bg-white text-black font-bold border border-zinc-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-400 focus:outline-none rounded-lg p-2.5 text-sm placeholder-zinc-400 shadow-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs text-white font-bold flex items-center gap-1.5 uppercase tracking-wider">
                          <Truck className="h-3.5 w-3.5 text-amber-400" /> Promo Doorstep Delivery Fee (£ GBP)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          name="promo_doorstep_fee"
                          value={formData.promo_doorstep_fee ?? ''}
                          onChange={handleInputChange}
                          onFocus={(e) => e.target.select()}
                          placeholder={`Std: £${((parseInt(formData.number_of_carton) || 1) * orgDoorstepRate).toLocaleString()}`}
                          className="w-full bg-white text-black font-bold border border-zinc-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-400 focus:outline-none rounded-lg p-2.5 text-sm placeholder-zinc-400 shadow-sm"
                        />
                      </div>
                    </div>
                  )}

                  {(() => {
                    const isPartner = Boolean((formData.partner_id && formData.partner_id !== '') || (formData.partner_name && formData.partner_name.trim() !== ''))
                    const isSea = formData.shipping_type === 'SEA'
                    const isPromo = Boolean(formData.is_promo)
                    const activeExRate = (isCustomPricing && customExchangeRate && !isNaN(parseFloat(customExchangeRate))) ? parseFloat(customExchangeRate) : orgExchangeRate
                    let currentPerKgRate = orgPerKgPrice
                    let rateLabel = ''
                    if (isCustomPricing && customPerKgRate !== '' && !isNaN(parseFloat(customPerKgRate))) {
                      currentPerKgRate = parseFloat(customPerKgRate)
                      rateLabel = '(Custom Rate)'
                    } else if (isPromo && orgPromoRate > 0) {
                      currentPerKgRate = orgPromoRate
                      rateLabel = '(Promo Rate)'
                    } else if (isSea && orgSeaShippingRate > 0) {
                      currentPerKgRate = orgSeaShippingRate
                      rateLabel = '(Sea Shipping Rate)'
                    } else if (isPartner && orgPartnerPerKgPrice > 0) {
                      currentPerKgRate = orgPartnerPerKgPrice
                      rateLabel = '(Partner Rate)'
                    }

                    const weightVal = parseFloat(formData.weight_kg) || 0
                    const isCustomPerKgInNgn = Boolean(isCustomPricing && customPerKgCurrency === 'NGN' && customPerKgRate !== '' && !isNaN(parseFloat(customPerKgRate)))
                    const weightFeeVal = isCustomPerKgInNgn
                      ? weightVal * currentPerKgRate
                      : weightVal * currentPerKgRate * activeExRate

                    let packagingFeeVal = 0
                    const parcelsForPackaging = (parseInt(formData.number_of_carton) || 1)
                    if (hasPackaging === 'YES') {
                      if (isCustomPricing && customPackagingFee !== '' && !isNaN(parseFloat(customPackagingFee))) {
                        packagingFeeVal = parcelsForPackaging * (parseFloat(customPackagingFee) || 0)
                      } else if (isPromo && formData.promo_packaging_fee !== undefined && formData.promo_packaging_fee !== null && String(formData.promo_packaging_fee) !== '') {
                        packagingFeeVal = parcelsForPackaging * (parseFloat(String(formData.promo_packaging_fee)) || 0)
                      } else {
                        packagingFeeVal = parcelsForPackaging * orgParcelRate
                      }
                    }

                    let doorstepFeeVal = 0
                    if (hasDoorstepDelivery === 'YES') {
                      const parcelsForDoorstep = (parseInt(formData.number_of_carton) || 1)
                      if (isCustomPricing && customDoorstepFee !== '' && !isNaN(parseFloat(customDoorstepFee))) {
                        doorstepFeeVal = parcelsForDoorstep * (parseFloat(customDoorstepFee) || 0) * activeExRate
                      } else if (isPromo && formData.promo_doorstep_fee !== undefined && formData.promo_doorstep_fee !== null && String(formData.promo_doorstep_fee) !== '') {
                        doorstepFeeVal = parcelsForDoorstep * (parseFloat(String(formData.promo_doorstep_fee)) || 0) * activeExRate
                      } else {
                        doorstepFeeVal = parcelsForDoorstep * orgDoorstepRate * activeExRate
                      }
                    }

                    const extraChargesNgn = formData.currency === 'GBP' ? ((parseFloat(formData.extra_charges) || 0) * activeExRate) : (parseFloat(formData.extra_charges) || 0)
                    const subtotalVal = packagingFeeVal + doorstepFeeVal + weightFeeVal + extraChargesNgn
                    const discountVal = (subtotalVal * (parseFloat(formData.discount_percentage) || 0)) / 100

                    return (hasPackaging === 'YES' || hasDoorstepDelivery === 'YES' || weightVal > 0 || (parseFloat(formData.discount_percentage) || 0) > 0 || isCustomPricing) && (
                      <div className="bg-black border border-zinc-800 p-3.5 rounded-xl space-y-2 text-white shadow-sm">
                        {isCustomPricing && (
                          <div className="flex items-center justify-between pb-1 border-b border-zinc-800 text-[11px]">
                            <span className="flex items-center gap-1.5 font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md">
                              <Sliders className="h-3 w-3" /> Custom Pricing Mode Active
                            </span>
                            <span className="text-zinc-400 font-mono text-[10px]">
                              Rate: £1 = ₦{activeExRate.toLocaleString()}
                            </span>
                          </div>
                        )}
                        <div className="text-xs text-white space-y-1.5 pt-1">
                          {hasPackaging === 'YES' && (packagingFeeVal > 0 || isPromo || isCustomPricing) && (
                            <div className="flex justify-between text-white font-medium">
                              <span>Packaging Fee {isCustomPricing && customPackagingFee ? `(${parcelsForPackaging} × ₦${(parseFloat(customPackagingFee) || 0).toLocaleString()} [Custom])` : isPromo && formData.promo_packaging_fee ? `(${parcelsForPackaging} × ₦${(parseFloat(String(formData.promo_packaging_fee)) || 0).toLocaleString()} [Promo])` : `(${parcelsForPackaging} × ₦${orgParcelRate.toLocaleString()})`}:</span>
                              <span className="font-semibold text-white">₦{packagingFeeVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {hasDoorstepDelivery === 'YES' && (doorstepFeeVal > 0 || isPromo || isCustomPricing) && (
                            <div className="flex justify-between text-white font-medium">
                              <span>Doorstep Delivery Fee {isCustomPricing && customDoorstepFee ? `(${(parseInt(formData.number_of_carton) || 1)} parcel(s) × £${(parseFloat(customDoorstepFee) || 0).toLocaleString()} @ ₦${activeExRate.toLocaleString()}/£ [Custom])` : isPromo && formData.promo_doorstep_fee ? '(Promo Override)' : `(${(parseInt(formData.number_of_carton) || 1)} parcel(s) × £${orgDoorstepRate.toLocaleString()} @ ₦${orgExchangeRate.toLocaleString()}/£)`}:</span>
                              <span className="font-semibold text-white">₦{doorstepFeeVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {weightVal > 0 && currentPerKgRate > 0 && (
                            <div className="flex justify-between text-white font-medium">
                              <span>
                                {isCustomPricing ? 'Weight Fee (Custom)' : isPromo ? 'Promo Shipping Fee' : isSea ? 'Sea Shipping Fee' : 'Weight Fee'} ({formData.weight_kg} kg × {isCustomPerKgInNgn ? `₦${currentPerKgRate.toLocaleString()}` : `£${currentPerKgRate.toLocaleString()}`} {rateLabel}{!isCustomPerKgInNgn ? ` @ ₦${activeExRate.toLocaleString()}/£` : ''}):
                              </span>
                              <span className="font-semibold text-white">₦{weightFeeVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {extraChargesNgn > 0 && (
                            <div className="flex justify-between text-white font-medium">
                              <span>Extra Charges:</span>
                              <span className="font-semibold text-white">₦{extraChargesNgn.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {(parseFloat(formData.discount_percentage) || 0) > 0 && (
                            <div className="flex justify-between text-white font-medium border-t border-zinc-800 pt-1.5">
                              <span>Discount ({formData.discount_percentage}%):</span>
                              <span className="font-semibold text-white">-₦{discountVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                        </div>
                        <div className="border-t border-zinc-800 pt-2 flex justify-between text-sm font-bold text-white">
                          <span>Calculated Total:</span>
                          <span className="font-bold text-white">₦{Math.max(0, subtotalVal - discountVal).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                        </div>
                      </div>
                    )
                  })()}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Invoice Number</label>
                      <input
                        type="text"
                        name="invoice_number"
                        value={formData.invoice_number}
                        onChange={handleInputChange}
                        placeholder="e.g. MINT-SEP-FRI-1001 (Auto if blank)"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Tag className="h-3.5 w-3.5 text-emerald-400" /> Delivery Company Tracking Number
                      </label>
                      <input
                        type="text"
                        name="dpd_tracking_number"
                        value={formData.dpd_tracking_number || formData.tracking_id}
                        onChange={handleInputChange}
                        placeholder="e.g. DPD-987654, FedEx-123, UPS-456"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Tag className="h-3.5 w-3.5 text-blue-400" /> Payment Reference Number
                      </label>
                      <input
                        type="text"
                        name="payment_reference_number"
                        value={formData.payment_reference_number}
                        onChange={handleInputChange}
                        placeholder="e.g. PAY-REF-9988"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Handshake className="h-3.5 w-3.5 text-indigo-400" /> Partner Assignment
                      </label>
                      <select
                        value={formData.partner_id}
                        onChange={(e) => handlePartnerSelect(e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                      >
                        <option value="" className="bg-zinc-950">Select Partner (Optional)</option>
                        {partnersList.map(p => (
                          <option key={p.id} value={p.id} className="bg-zinc-950">
                            {p.first_name} {p.last_name === '.' ? '' : p.last_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: PACKAGE DETAILS */}
              {activeTab === 'package' && (
                <div className="space-y-4">
                  {/* Items Received & Items Shipped */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Item Received</label>
                      <textarea
                        name="item_received"
                        value={formData.item_received}
                        onChange={handleInputChange}
                        rows={2}
                        placeholder="List items received at warehouse..."
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Items Shipped</label>
                      <textarea
                        name="items_shipped"
                        value={formData.items_shipped}
                        onChange={handleInputChange}
                        rows={2}
                        placeholder="List items shipped in transit..."
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>
                  </div>

                  {/* Items Received at Destination & DPD Tracking & Payment Ref */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Items Recieved (At Destination)</label>
                      <textarea
                        name="items_recieved"
                        value={formData.items_recieved}
                        onChange={handleInputChange}
                        rows={2}
                        placeholder="List items verified upon arrival..."
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Tag className="h-3.5 w-3.5 text-emerald-400" /> Delivery Company Tracking Number
                      </label>
                      <input
                        type="text"
                        name="dpd_tracking_number"
                        value={formData.dpd_tracking_number || formData.tracking_id}
                        onChange={handleInputChange}
                        placeholder="e.g. DPD-987654, FedEx-123, UPS-456"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Tag className="h-3.5 w-3.5 text-blue-400" /> Payment Reference Number
                      </label>
                      <input
                        type="text"
                        name="payment_reference_number"
                        value={formData.payment_reference_number}
                        onChange={handleInputChange}
                        placeholder="e.g. PAY-REF-9988"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>
                  </div>

                  {/* Weight (kg), Declared Value, Extra Charges & Recorded By */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Weight (kg)</label>
                      <input
                        type="number"
                        step="0.01"
                        name="weight_kg"
                        value={formData.weight_kg}
                        onChange={handleInputChange}
                        placeholder="0.00"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Declared Value</label>
                      <input
                        type="number"
                        step="0.01"
                        name="value"
                        value={formData.value}
                        onChange={handleInputChange}
                        placeholder="0.00"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-amber-400 font-semibold flex items-center gap-1">
                        <Coins className="h-3.5 w-3.5 text-amber-400" /> Extra Charges
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        name="extra_charges"
                        value={formData.extra_charges}
                        onChange={handleInputChange}
                        placeholder="0.00"
                        className="w-full bg-zinc-900 border border-amber-500/30 focus:border-amber-500 focus:outline-none rounded-lg p-2.5 text-sm text-amber-200 placeholder-zinc-600 font-medium"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <UserIcon className="h-3.5 w-3.5 text-zinc-400" /> Recorded By (Staff)
                      </label>
                      <select
                        name="recorded_by_id"
                        value={formData.recorded_by_id}
                        onChange={handleInputChange}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                      >
                        <option value="" className="bg-zinc-950">Select Staff Member</option>
                        {usersData?.map(u => (
                          <option key={u.id} value={u.id} className="bg-zinc-950">
                            {u.first_name} {u.last_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Special Note */}
                  <div className="space-y-1.5">
                    <label className="text-xs text-zinc-300 font-semibold">Special Note</label>
                    <textarea
                      name="note"
                      value={formData.note}
                      onChange={handleInputChange}
                      rows={2}
                      placeholder="Add any special handling instructions or notes..."
                      className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                    />
                  </div>

                  {/* Currency, Conversion Rate, Discount & Auto Currency Conversion Fields (Last Card on Package Details) */}
                  <div className="bg-zinc-900/60 p-3.5 rounded-xl border border-zinc-800 space-y-3 mt-4">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-zinc-800 pb-2.5">
                      <div>
                        <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider flex items-center gap-1.5">
                          <DollarSign className="h-4 w-4 text-emerald-400" /> Currency & Pricing Configuration
                        </span>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          {isCustomPricing ? 'Custom Pricing Mode Active (overriding default rates)' : `Configured Rate: £1 = ₦${orgExchangeRate.toLocaleString()}`}
                        </p>
                      </div>

                      {/* Custom Pricing Toggle */}
                      <div className="flex items-center gap-2 bg-zinc-950/80 px-3 py-1.5 rounded-lg border border-zinc-800">
                        <span className="text-xs font-semibold text-zinc-300">
                          Custom Pricing:
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCustomPricingToggle(!isCustomPricing)}
                          className={`relative inline-flex h-5 w-10 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            isCustomPricing ? 'bg-emerald-600' : 'bg-zinc-700'
                          }`}
                          role="switch"
                          aria-checked={isCustomPricing}
                        >
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                              isCustomPricing ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                        <span className={`text-[11px] font-bold ${isCustomPricing ? 'text-emerald-400' : 'text-zinc-500'}`}>
                          {isCustomPricing ? 'ON (Manual)' : 'OFF (Default)'}
                        </span>
                      </div>
                    </div>

                    {isCustomPricing && (
                      <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3 space-y-2.5 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                            <Sliders className="h-3.5 w-3.5" /> Itemized Custom Rates Override
                          </div>
                          <span className="text-[10px] text-zinc-400">
                            Custom values override organization defaults for this shipment
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                              <span>Price / Kg</span>
                              <span className="text-[10px] text-zinc-500 font-normal">
                                Org: {customPerKgCurrency === 'NGN' ? `₦${Math.round(orgPerKgPrice * orgExchangeRate).toLocaleString()}` : `£${orgPerKgPrice}`}
                              </span>
                            </label>
                            <div className="flex rounded-lg border border-zinc-700 focus-within:border-emerald-500 overflow-hidden bg-zinc-900">
                              <input
                                type="number"
                                step={customPerKgCurrency === 'NGN' ? '100' : '0.01'}
                                value={customPerKgRate}
                                onChange={(e) => handleCustomPerKgChange(e.target.value)}
                                placeholder={customPerKgCurrency === 'NGN' ? `e.g. ${Math.round(orgPerKgPrice * orgExchangeRate)}` : `e.g. ${orgPerKgPrice || '3.90'}`}
                                style={{ color: '#000000' }}
                                className="w-full bg-zinc-900 p-2 text-xs text-black placeholder:text-black placeholder-black font-mono font-medium custom-pricing-input focus:outline-none flex-1 min-w-0"
                              />
                              <select
                                value={customPerKgCurrency}
                                onChange={(e) => handleCustomPerKgCurrencyChange(e.target.value as 'GBP' | 'NGN')}
                                aria-label="Price per Kg currency"
                                title="Choose currency symbol: £ or ₦"
                                className="bg-zinc-800 text-emerald-400 text-xs font-bold px-2 py-2 border-l border-zinc-700 focus:outline-none cursor-pointer hover:bg-zinc-700/80 transition-colors shrink-0"
                              >
                                <option value="GBP" className="bg-zinc-900 text-zinc-100">£</option>
                                <option value="NGN" className="bg-zinc-900 text-zinc-100">₦</option>
                              </select>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                              <span>Packaging / Carton (₦)</span>
                              <span className="text-[10px] text-zinc-500 font-normal">Org: ₦{orgParcelRate}</span>
                            </label>
                            <input
                              type="number"
                              step="100"
                              value={customPackagingFee}
                              onChange={(e) => handleCustomPkgFeeChange(e.target.value)}
                              placeholder={`e.g. ${orgParcelRate || '3000'}`}
                              style={{ color: '#000000' }}
                              className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs text-black placeholder:text-black placeholder-black font-mono font-medium custom-pricing-input"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                              <span>Doorstep Delivery (£)</span>
                              <span className="text-[10px] text-zinc-500 font-normal">Org: £{orgDoorstepRate}</span>
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={customDoorstepFee}
                              onChange={(e) => handleCustomDsFeeChange(e.target.value)}
                              placeholder={`e.g. ${orgDoorstepRate || '15.00'}`}
                              style={{ color: '#000000' }}
                              className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs text-black placeholder:text-black placeholder-black font-mono font-medium custom-pricing-input"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                              <span>Exchange Rate (₦ / £)</span>
                              <span className="text-[10px] text-zinc-500 font-normal">Org: ₦{orgExchangeRate}</span>
                            </label>
                            <input
                              type="number"
                              step="1"
                              value={customExchangeRate}
                              onChange={(e) => handleCustomExRateChange(e.target.value)}
                              placeholder={`e.g. ${orgExchangeRate || '2000'}`}
                              style={{ color: '#000000' }}
                              className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs text-black placeholder:text-black placeholder-black font-mono font-medium custom-pricing-input"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold" style={{ color: '#0f0000' }}>Primary Currency</label>
                        <select
                          name="currency"
                          value={formData.currency}
                          onChange={(e) => {
                            handleInputChange(e)
                            if (e.target.value === 'GBP' && amountGbp) {
                              setFormData(prev => ({ ...prev, amount: amountGbp, conversion_rate: String(orgExchangeRate) }))
                            } else if (e.target.value === 'NGN' && amountNgn) {
                              setFormData(prev => ({ ...prev, amount: amountNgn, conversion_rate: '1.0000' }))
                            }
                          }}
                          style={{ backgroundColor: '#f7f5f5', color: '#0f0000' }}
                          className="w-full border border-zinc-300 focus:border-emerald-600 focus:outline-none rounded-lg p-2 text-xs font-bold cursor-pointer"
                        >
                          <option value="NGN" className="bg-[#f7f5f5] text-[#0f0000]">NGN (₦)</option>
                          <option value="GBP" className="bg-[#f7f5f5] text-[#0f0000]">GBP (£)</option>
                          <option value="USD" className="bg-[#f7f5f5] text-[#0f0000]">USD ($)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold" style={{ color: '#0f0000' }}>Amount (NGN ₦)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={amountNgn}
                          onChange={(e) => handleAmountNgnChange(e.target.value)}
                          placeholder="0.00"
                          style={{ backgroundColor: '#f7f5f5', color: '#0f0000' }}
                          className="w-full border border-zinc-300 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs font-bold placeholder-zinc-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold" style={{ color: '#0f0000' }}>Amount (GBP £)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={amountGbp}
                          onChange={(e) => handleAmountGbpChange(e.target.value)}
                          placeholder="0.00"
                          style={{ backgroundColor: '#f7f5f5', color: '#0f0000' }}
                          className="w-full border border-zinc-300 focus:border-blue-500 focus:outline-none rounded-lg p-2 text-xs font-bold placeholder-zinc-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold" style={{ color: '#0f0000' }}>Discount (%)</label>
                        <input
                          type="number"
                          name="discount_percentage"
                          step="0.01"
                          min="0"
                          max="100"
                          value={formData.discount_percentage}
                          onChange={handleInputChange}
                          placeholder="e.g. 10"
                          style={{ backgroundColor: '#f7f5f5', color: '#0f0000' }}
                          className="w-full border border-zinc-300 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs font-bold placeholder-zinc-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Modal Actions */}
              <div className="pt-4 border-t border-zinc-900 flex justify-between items-center">
                {activeTab === 'shipment' ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab('package')}
                    className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    Next: Package Details <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab('shipment')}
                    className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" /> Back to Shipment Details
                  </button>
                )}

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-zinc-800 text-zinc-300 hover:bg-zinc-900 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={createShipmentMutation.isPending}
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-600/20 cursor-pointer flex items-center gap-2 disabled:opacity-50"
                  >
                    {createShipmentMutation.isPending && (
                      <span className="h-3.5 w-3.5 rounded-full border border-white border-t-transparent animate-spin"></span>
                    )}
                    Save Shipment
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DETAIL DRAWER FOR VIEWING SHIPMENT */}
      {isDetailDrawerOpen && selectedShipment && (
        <div className="fixed inset-0 z-50 flex justify-end backdrop-blur-sm bg-black/60">
          <div className="bg-zinc-950 border-l border-zinc-800 w-full max-w-md h-full p-6 overflow-y-auto space-y-6 flex flex-col">
            <div className="flex items-center justify-between border-b border-zinc-900 pb-4">
              <div className="flex items-center gap-2">
                <Truck className="h-5 w-5 text-emerald-400" />
                <h3 className="font-bold text-lg text-white">Shipment Details</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setIsDetailDrawerOpen(false)
                    handleOpenEditShipmentModal(selectedShipment)
                  }}
                  className="px-2.5 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-400 hover:bg-amber-500/20 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  onClick={() => {
                    const trackingOrInv = selectedShipment.invoice_number || selectedShipment.tracking_id || 'this shipment'
                    requestDeleteShipment(selectedShipment.id, trackingOrInv)
                  }}
                  className="px-2.5 py-1 bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
                <button
                  onClick={() => {
                    setIsDetailDrawerOpen(false)
                    setSelectedShipment(null)
                  }}
                  className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="space-y-4 flex-1 text-sm text-zinc-300">
              <div className="bg-zinc-900/60 p-4 rounded-xl border border-zinc-800 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Invoice Number</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-emerald-400 text-sm">{selectedShipment.invoice_number || '-'}</span>
                    {selectedShipment.invoice_number && (
                      <button
                        onClick={() => handleViewShipmentInvoice(selectedShipment)}
                        className="px-2 py-1 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 border border-emerald-500/30 rounded text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <FileText className="h-3 w-3" /> View Invoice
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-zinc-800">
                  <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Date Created</span>
                  <span className="text-xs text-amber-300 font-bold font-mono">{selectedShipment.created_at ? new Date(selectedShipment.created_at).toLocaleString() : '-'}</span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-zinc-800">
                  <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Created By</span>
                  <span className="text-xs text-zinc-200 font-semibold flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                    {selectedShipment.recorded_by
                      ? ([selectedShipment.recorded_by.first_name, selectedShipment.recorded_by.last_name].filter(Boolean).join(' ').trim() || selectedShipment.recorded_by.email || '-')
                      : '-'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-zinc-800">
                  <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Shipment Date</span>
                  <span className="text-xs text-emerald-400 font-bold font-mono">{selectedShipment.shipment_date || selectedShipment.date || '-'}</span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-zinc-800">
                  <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Shipment Status</span>
                  {getStatusBadge(selectedShipment.shipment_status)}
                </div>
              </div>

              {/* Quick Escalate Action */}
              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-red-400 font-medium">
                  <ShieldAlert className="h-4 w-4" />
                  <span>Report issue or customer complaint?</span>
                </div>
                <button
                  onClick={() => handleEscalateShipment(selectedShipment)}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-bold transition-all shadow-md shadow-red-600/20 cursor-pointer flex items-center gap-1"
                >
                  <Plus className="h-3.5 w-3.5" /> Escalate
                </button>
              </div>

              {/* Receiver & Sender */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Sender Info (Origin)</h4>
                  <div className="bg-zinc-900/40 p-3 rounded-lg border border-zinc-800/80 space-y-1 text-xs">
                    <p className="font-semibold text-white">{selectedShipment.sender_name || 'N/A'}</p>
                    <p className="text-zinc-400">{selectedShipment.sender_phone || 'No phone'}</p>
                    <p className="text-zinc-400">{selectedShipment.sender_email || 'No email'}</p>
                    <p className="text-zinc-400 italic pt-1">{selectedShipment.sender_address || 'No address'}</p>
                  </div>
                </div>
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Receiver Info (Destination)</h4>
                  <div className="bg-zinc-900/40 p-3 rounded-lg border border-zinc-800/80 space-y-1 text-xs">
                    <p className="font-semibold text-white">{selectedShipment.receiver_name || 'N/A'}</p>
                    <p className="text-zinc-400">{selectedShipment.receiver_phone || 'No phone'}</p>
                    <p className="text-zinc-400">{selectedShipment.receiver_email || 'No email'}</p>
                    <p className="text-zinc-400 italic pt-1">{selectedShipment.receiver_address || 'No address'}</p>
                  </div>
                </div>
              </div>

              {/* Package & Financial Info */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Financial & Package Info</h4>
                <div className="bg-zinc-900/40 p-3 rounded-lg border border-zinc-800/80 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Amount:</span>
                    <span className="font-bold text-white flex items-center gap-1.5">
                      <span>{selectedShipment.currency} {Number(selectedShipment.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                      {Number(selectedShipment.discount_percentage) > 0 && (
                        <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-bold">
                          -{selectedShipment.discount_percentage}%
                        </span>
                      )}
                    </span>
                  </div>
                  {Number(selectedShipment.discount_percentage) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Discount:</span>
                      <span className="text-amber-400 font-bold">{selectedShipment.discount_percentage}%</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Conversion Rate:</span>
                    <span className="text-zinc-300 font-mono">{selectedShipment.conversion_rate}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Parcels & Weight:</span>
                    <span className="text-zinc-300">{selectedShipment.number_of_carton} Parcel(s) / {selectedShipment.weight_kg} kg</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Doorstep Delivery:</span>
                    <span className={selectedShipment.has_doorstep_delivery ? "text-sky-400 font-bold flex items-center gap-1" : "text-zinc-400"}>
                      {selectedShipment.has_doorstep_delivery ? 'Yes (Included)' : 'No'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-zinc-500">Video Link:</span>
                    {selectedShipment.video_link ? (
                      <a
                        href={selectedShipment.video_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-purple-400 hover:text-purple-300 font-semibold underline flex items-center gap-1 text-xs"
                      >
                        <ExternalLink className="h-3 w-3" /> View Video
                      </a>
                    ) : (
                      <span className="text-zinc-500 text-xs">N/A</span>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Packager:</span>
                    <span className="text-zinc-200 font-medium">{selectedShipment.packager || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Declared Value:</span>
                    <span className="text-zinc-300">{selectedShipment.currency} {selectedShipment.value}</span>
                  </div>
                  {Number(selectedShipment.extra_charges) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-amber-400 font-semibold flex items-center gap-1">
                        <Coins className="h-3 w-3" /> Extra Service Charges:
                      </span>
                      <span className="text-amber-300 font-bold font-mono">
                        {selectedShipment.currency} {Number(selectedShipment.extra_charges).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Package Items & Notes */}
              {(selectedShipment.item_received || selectedShipment.items_shipped || selectedShipment.note) && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Package Notes & Items</h4>
                  <div className="bg-zinc-900/40 p-3 rounded-lg border border-zinc-800/80 space-y-2 text-xs">
                    {selectedShipment.item_received && (
                      <div>
                        <span className="text-zinc-500 block">Item Received:</span>
                        <p className="text-zinc-300">{selectedShipment.item_received}</p>
                      </div>
                    )}
                    {selectedShipment.items_shipped && (
                      <div>
                        <span className="text-zinc-500 block">Items Shipped:</span>
                        <p className="text-zinc-300">{selectedShipment.items_shipped}</p>
                      </div>
                    )}
                    {selectedShipment.note && (
                      <div>
                        <span className="text-zinc-500 block">Note:</span>
                        <p className="text-zinc-300 italic">{selectedShipment.note}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Action Footer */}
            <div className="pt-4 border-t border-zinc-900 flex justify-between items-center">
              <button
                onClick={() => {
                  const trackingOrInv = selectedShipment.invoice_number || selectedShipment.tracking_id || 'this shipment'
                  requestDeleteShipment(selectedShipment.id, trackingOrInv)
                }}
                className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Shipment
              </button>

              <button
                onClick={() => {
                  setIsDetailDrawerOpen(false)
                  setSelectedShipment(null)
                }}
                className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE SHIPMENT ESCALATION MODAL */}
      {isEscalationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-md bg-black/75 p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-zinc-900 flex justify-between items-center bg-zinc-900/40">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-red-400" />
                <h3 className="text-md font-bold text-white">Log Shipment Escalation</h3>
              </div>
              <button
                onClick={() => setIsEscalationModalOpen(false)}
                className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!escalationFormData.complaint_summary.trim()) {
                  setEscalationFormError('Complaint Summary is required.')
                  return
                }
                createEscalationMutation.mutate(escalationFormData)
              }}
              className="p-6 space-y-4 flex-1 overflow-y-auto max-h-[75vh]"
            >
              {escalationFormError && (
                <div className="bg-red-500/10 border border-red-500/20 p-3 rounded-lg text-red-400 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4.5 w-4.5 flex-shrink-0" />
                  <span>{escalationFormError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* 1. Date */}
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-zinc-400" /> Date
                  </label>
                  <input
                    type="date"
                    value={escalationFormData.date}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, date: e.target.value }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                  />
                </div>

                {/* 2. Escalating For (Shipment) */}
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                    <Package className="h-3.5 w-3.5 text-zinc-400" /> Escalating For (Shipment)
                  </label>
                  <select
                    value={escalationFormData.shipment_id}
                    onChange={(e) => {
                      const selectedSh = shipmentsData?.find(s => s.id === e.target.value)
                      setEscalationFormData(prev => ({
                        ...prev,
                        shipment_id: e.target.value,
                        customer_name: selectedSh?.receiver_name || prev.customer_name
                      }))
                    }}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                  >
                    <option value="" className="bg-zinc-950">Select Shipment (Invoice Number)</option>
                    {shipmentsData?.map(s => (
                      <option key={s.id} value={s.id} className="bg-zinc-950">
                        {s.invoice_number || s.tracking_id} - {s.receiver_name || 'No Receiver'}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 3. Customer Name / Partner */}
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                    <UserIcon className="h-3.5 w-3.5 text-zinc-400" /> Customer Name (Contact Partner)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={escalationFormData.customer_id}
                      onChange={(e) => {
                        const contact = contactsData?.find(c => c.id === e.target.value)
                        const name = contact ? [contact.first_name, contact.last_name === '.' ? '' : contact.last_name].filter(Boolean).join(' ') : ''
                        setEscalationFormData(prev => ({
                          ...prev,
                          customer_id: e.target.value,
                          customer_name: name || prev.customer_name
                        }))
                      }}
                      className="bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                    >
                      <option value="" className="bg-zinc-950">Select Existing Contact</option>
                      {contactsData?.map(c => (
                        <option key={c.id} value={c.id} className="bg-zinc-950">
                          {c.first_name} {c.last_name === '.' ? '' : c.last_name} ({c.phone || c.email || 'Contact'})
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      placeholder="Or type customer name..."
                      value={escalationFormData.customer_name}
                      onChange={(e) => setEscalationFormData(prev => ({ ...prev, customer_name: e.target.value }))}
                      className="bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                    />
                  </div>
                </div>

                {/* 4. Escalation Type */}
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                    <Tag className="h-3.5 w-3.5 text-zinc-400" /> Escalation Type
                  </label>
                  <select
                    value={escalationFormData.escalation_type}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, escalation_type: e.target.value as EscalationType }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                  >
                    <option value="DELAY" className="bg-zinc-950">Delay in Delivery</option>
                    <option value="DAMAGED_GOODS" className="bg-zinc-950">Damaged Goods</option>
                    <option value="MISSING_ITEM" className="bg-zinc-950">Missing Item</option>
                    <option value="BILLING_ISSUE" className="bg-zinc-950">Billing Issue</option>
                    <option value="CUSTOMS_HOLD" className="bg-zinc-950">Customs Hold</option>
                    <option value="WRONG_DELIVERY" className="bg-zinc-950">Wrong Delivery</option>
                    <option value="OTHER" className="bg-zinc-950">Other</option>
                  </select>
                </div>

                {/* 5. Priority */}
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                    <AlertOctagon className="h-3.5 w-3.5 text-zinc-400" /> Priority
                  </label>
                  <select
                    value={escalationFormData.priority}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, priority: e.target.value as EscalationPriority }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                  >
                    <option value="LOW" className="bg-zinc-950">Low</option>
                    <option value="MEDIUM" className="bg-zinc-950">Medium</option>
                    <option value="HIGH" className="bg-zinc-950">High</option>
                    <option value="URGENT" className="bg-zinc-950">Urgent</option>
                  </select>
                </div>

                {/* 6. Complaint Summary */}
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                    <MessageSquare className="h-3.5 w-3.5 text-zinc-400" /> Complaint Summary <span className="text-red-400">*</span>
                  </label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Provide details of the customer complaint or shipment issue..."
                    value={escalationFormData.complaint_summary}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, complaint_summary: e.target.value }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                  />
                </div>

                {/* 7. Status */}
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-zinc-400" /> Status
                  </label>
                  <select
                    value={escalationFormData.status}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, status: e.target.value as EscalationStatus }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                  >
                    <option value="OPEN" className="bg-zinc-950">Open</option>
                    <option value="IN_PROGRESS" className="bg-zinc-950">In Progress</option>
                    <option value="RESOLVED" className="bg-zinc-950">Resolved</option>
                    <option value="CLOSED" className="bg-zinc-950">Closed</option>
                  </select>
                </div>

                {/* 8. Escalation To (Admins/Managers) */}
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                    <UserCheck className="h-3.5 w-3.5 text-zinc-400" /> Escalation To (Admin / Manager)
                  </label>
                  <select
                    value={escalationFormData.escalation_to_id}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, escalation_to_id: e.target.value }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                  >
                    <option value="" className="bg-zinc-950">Select Admin/Manager</option>
                    {adminManagerUsers.map(u => (
                      <option key={u.id} value={u.id} className="bg-zinc-950">
                        {u.first_name} {u.last_name} ({u.role || 'Admin'})
                      </option>
                    ))}
                  </select>
                </div>

                {/* 9. Internal Notes */}
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs text-zinc-300 font-semibold">Internal Team Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Internal team discussions or notes (not shared with customer)..."
                    value={escalationFormData.internal}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, internal: e.target.value }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                  />
                </div>

                {/* 10 & 11. Resolution & Resolution Date */}
                <div className="space-y-1.5 sm:col-span-2 border-t border-zinc-900 pt-3">
                  <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Resolution Details & Resolution Date
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <textarea
                      rows={2}
                      placeholder="Resolution details or steps taken..."
                      value={escalationFormData.resolution}
                      onChange={(e) => setEscalationFormData(prev => ({ ...prev, resolution: e.target.value }))}
                      className="sm:col-span-2 bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                    />
                    <input
                      type="date"
                      value={escalationFormData.resolution_date}
                      onChange={(e) => setEscalationFormData(prev => ({ ...prev, resolution_date: e.target.value }))}
                      className="bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                    />
                  </div>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="pt-4 border-t border-zinc-900 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsEscalationModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-800 text-zinc-300 hover:bg-zinc-900 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createEscalationMutation.isPending}
                  className="px-5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold shadow-lg shadow-red-600/20 cursor-pointer flex items-center gap-2 disabled:opacity-50"
                >
                  {createEscalationMutation.isPending && (
                    <span className="h-3.5 w-3.5 rounded-full border border-white border-t-transparent animate-spin"></span>
                  )}
                  Save Escalation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DETAIL DRAWER FOR VIEWING / UPDATING ESCALATION */}
      {isEscalationDrawerOpen && selectedEscalation && (
        <div className="fixed inset-0 z-50 flex justify-end backdrop-blur-sm bg-black/60">
          <div className="bg-zinc-950 border-l border-zinc-800 w-full max-w-lg h-full p-6 overflow-y-auto space-y-6 flex flex-col">
            <div className="flex items-center justify-between border-b border-zinc-900 pb-4">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-red-400" />
                <h3 className="font-bold text-lg text-white">Escalation Details</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setIsEscalationDrawerOpen(false)
                    handleOpenEditEscalationModal(selectedEscalation)
                  }}
                  className="px-2.5 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-400 hover:bg-amber-500/20 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  onClick={() => {
                    const identifier = selectedEscalation.customer_name || selectedEscalation.complaint_summary || 'this record'
                    requestDeleteEscalation(selectedEscalation.id, identifier)
                  }}
                  className="px-2.5 py-1 bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
                <button
                  onClick={() => {
                    setIsEscalationDrawerOpen(false)
                    setSelectedEscalation(null)
                  }}
                  className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="space-y-5 flex-1 text-sm text-zinc-300">
              {/* Badges Overview */}
              <div className="bg-zinc-900/60 p-4 rounded-xl border border-zinc-800 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Incident Date</span>
                  <span className="text-xs text-zinc-300 font-medium">{selectedEscalation.date || 'N/A'}</span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Created By</span>
                  <span className="text-xs text-zinc-200 font-semibold flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                    {selectedEscalation.created_by
                      ? ([selectedEscalation.created_by.first_name, selectedEscalation.created_by.last_name].filter(Boolean).join(' ').trim() || selectedEscalation.created_by.email || '-')
                      : '-'}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Priority & Type</span>
                  <div className="flex items-center gap-2">
                    {getEscalationPriorityBadge(selectedEscalation.priority)}
                    <span className="px-2 py-0.5 rounded text-[11px] bg-zinc-800 text-zinc-300 border border-zinc-700 font-medium">
                      {getEscalationTypeLabel(selectedEscalation.escalation_type)}
                    </span>
                  </div>
                </div>

                <div className="flex justify-between items-center pt-2 border-t border-zinc-800">
                  <span className="text-xs text-zinc-500 uppercase tracking-wider font-semibold">Current Status</span>
                  {getEscalationStatusBadge(selectedEscalation.status)}
                </div>
              </div>

              {/* Linked Shipment & Customer */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-zinc-900/40 p-3 rounded-lg border border-zinc-800/80 space-y-1 text-xs">
                  <span className="text-zinc-500 font-semibold block">Escalating For</span>
                  {selectedEscalation.shipment ? (
                    <div>
                      <p className="font-bold text-emerald-400 font-mono">{selectedEscalation.shipment.invoice_number || selectedEscalation.shipment.tracking_id}</p>
                      <p className="text-zinc-400">{selectedEscalation.shipment.receiver_name || 'Receiver N/A'}</p>
                    </div>
                  ) : (
                    <p className="text-zinc-500 italic">No shipment linked</p>
                  )}
                </div>

                <div className="bg-zinc-900/40 p-3 rounded-lg border border-zinc-800/80 space-y-1 text-xs">
                  <span className="text-zinc-500 font-semibold block">Customer Contact</span>
                  <p className="font-bold text-white">{selectedEscalation.customer_name || 'N/A'}</p>
                </div>
              </div>

              {/* Complaint Summary */}
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Complaint Summary</h4>
                <div className="bg-zinc-900/40 p-3.5 rounded-lg border border-zinc-800 text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {selectedEscalation.complaint_summary}
                </div>
              </div>

              {/* Update Status & Assigned Admin */}
              <div className="bg-zinc-900/60 p-4 rounded-xl border border-zinc-800 space-y-3">
                <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Manage Escalation</h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400 font-semibold">Change Status</label>
                    <select
                      value={selectedEscalation.status}
                      onChange={(e) => {
                        const newStatus = e.target.value
                        updateEscalationMutation.mutate({
                          id: selectedEscalation.id,
                          data: { status: newStatus }
                        })
                      }}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-xs text-zinc-200 cursor-pointer"
                    >
                      <option value="OPEN">Open</option>
                      <option value="IN_PROGRESS">In Progress</option>
                      <option value="RESOLVED">Resolved</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400 font-semibold">Assign Admin / Manager</label>
                    <select
                      value={selectedEscalation.escalation_to?.id || ''}
                      onChange={(e) => {
                        updateEscalationMutation.mutate({
                          id: selectedEscalation.id,
                          data: { escalation_to_id: e.target.value || null }
                        })
                      }}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-xs text-zinc-200 cursor-pointer"
                    >
                      <option value="">Unassigned</option>
                      {adminManagerUsers.map(u => (
                        <option key={u.id} value={u.id}>
                          {u.first_name} {u.last_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Resolution & Resolution Date */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                  <CheckCircle2 className="h-4 w-4" /> Resolution Details
                </h4>
                <textarea
                  rows={3}
                  placeholder="Record resolution notes..."
                  defaultValue={selectedEscalation.resolution || ''}
                  onBlur={(e) => {
                    if (e.target.value !== (selectedEscalation.resolution || '')) {
                      updateEscalationMutation.mutate({
                        id: selectedEscalation.id,
                        data: { resolution: e.target.value }
                      })
                    }
                  }}
                  className="w-full bg-zinc-900/60 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-3 text-xs text-zinc-200 placeholder-zinc-600"
                />
                {selectedEscalation.resolution_date && (
                  <p className="text-[11px] text-zinc-500 text-right">
                    Resolved on: <span className="text-zinc-300 font-medium">{selectedEscalation.resolution_date}</span>
                  </p>
                )}
              </div>

              {/* Internal Notes */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">Internal Notes</h4>
                <textarea
                  rows={2}
                  placeholder="Add internal notes..."
                  defaultValue={selectedEscalation.internal || ''}
                  onBlur={(e) => {
                    if (e.target.value !== (selectedEscalation.internal || '')) {
                      updateEscalationMutation.mutate({
                        id: selectedEscalation.id,
                        data: { internal: e.target.value }
                      })
                    }
                  }}
                  className="w-full bg-zinc-900/60 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-3 text-xs text-zinc-200 placeholder-zinc-600"
                />
              </div>

              {/* Action Footer */}
              <div className="pt-4 border-t border-zinc-900 flex justify-between items-center">
                <button
                  onClick={() => {
                    const identifier = selectedEscalation.customer_name || selectedEscalation.complaint_summary || 'this record'
                    requestDeleteEscalation(selectedEscalation.id, identifier)
                  }}
                  className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete Record
                </button>

                <button
                  onClick={() => {
                    setIsEscalationDrawerOpen(false)
                    setSelectedEscalation(null)
                  }}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* EDIT SHIPMENT MODAL */}
      {isEditShipmentModalOpen && editingShipment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-md bg-black/75 p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col">
            <div className="px-6 py-4 border-b border-zinc-900 flex justify-between items-center bg-zinc-900/40">
              <div className="flex items-center gap-2">
                <Edit3 className="h-5 w-5 text-amber-400" />
                <h3 className="text-md font-bold text-white">Edit Shipment ({editingShipment.invoice_number || ''})</h3>
              </div>
              <button
                onClick={() => {
                  setIsEditShipmentModalOpen(false)
                  setEditingShipment(null)
                }}
                className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!formData.receiver_name.trim()) {
                  setFormError('Receiver Name is required.')
                  setActiveTab('shipment')
                  return
                }
                updateShipmentMutation.mutate({ id: editingShipment.id, payload: formData })
              }}
              className="p-6 space-y-4 flex-1 overflow-y-auto max-h-[75vh]"
            >
              {formError && (
                <div className="bg-red-500/10 border border-red-500/20 p-3 rounded-lg text-red-400 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4.5 w-4.5 flex-shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Form Navigation Tabs */}
              <div className="flex gap-2 border-b border-zinc-900 pb-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('shipment')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    activeTab === 'shipment'
                      ? 'bg-amber-600/20 text-amber-400 border border-amber-500/30'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  1. Shipment & Contacts
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('package')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    activeTab === 'package'
                      ? 'bg-amber-600/20 text-amber-400 border border-amber-500/30'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  2. Package & Note Details
                </button>
              </div>

              {/* TAB 1: SHIPMENT DETAILS */}
              {activeTab === 'shipment' && (
                <div className="space-y-4">
                  {/* SENDER INPUTS */}
                  <div className="p-3.5 bg-zinc-900/40 rounded-xl border border-zinc-800 space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-zinc-300 uppercase tracking-wider">Sender Info (Origin)</span>
                      <span className="text-[11px] text-zinc-500">Sender / Origin Contact</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <ContactSearchCombobox
                        label="Select Sender Contact"
                        placeholder="Search sender by name, phone, or email..."
                        contacts={contactsData}
                        selectedContactId={formData.sender_id}
                        onSelect={handleSenderSelect}
                        onClear={() => handleSenderSelect('')}
                      />

                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold">Sender Name</label>
                        <input
                          type="text"
                          name="sender_name"
                          value={formData.sender_name}
                          onChange={handleInputChange}
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold">Sender Phone</label>
                        <input
                          type="text"
                          name="sender_phone"
                          value={formData.sender_phone}
                          onChange={handleInputChange}
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold">Sender Email</label>
                        <input
                          type="email"
                          name="sender_email"
                          value={formData.sender_email}
                          onChange={handleInputChange}
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-400 font-semibold">Sender Address</label>
                      <textarea
                        name="sender_address"
                        value={formData.sender_address}
                        onChange={handleInputChange}
                        rows={2}
                        className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                      />
                    </div>
                  </div>

                  {/* RECEIVER INPUTS */}
                  <div className="p-3.5 bg-zinc-900/40 rounded-xl border border-zinc-800 space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Receiver Info (Destination) *</span>
                      <span className="text-[11px] text-zinc-500">Receiver / Client Contact</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <ContactSearchCombobox
                        label="Select Receiver Contact"
                        placeholder="Search receiver by name, phone, or email..."
                        contacts={contactsData}
                        selectedContactId={formData.receiver_id}
                        onSelect={handleReceiverSelect}
                        onClear={() => handleReceiverSelect('')}
                      />

                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold">Receiver Name *</label>
                        <input
                          type="text"
                          name="receiver_name"
                          value={formData.receiver_name}
                          onChange={handleInputChange}
                          required
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold">Receiver Phone</label>
                        <input
                          type="text"
                          name="receiver_phone"
                          value={formData.receiver_phone}
                          onChange={handleInputChange}
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs text-zinc-400 font-semibold">Receiver Email</label>
                        <input
                          type="email"
                          name="receiver_email"
                          value={formData.receiver_email}
                          onChange={handleInputChange}
                          className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-400 font-semibold">Receiver Address</label>
                      <textarea
                        name="receiver_address"
                        value={formData.receiver_address}
                        onChange={handleInputChange}
                        rows={2}
                        className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                      />
                    </div>
                  </div>

                  {/* Date, Shipping Method & Shipment Status */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-emerald-400" /> Date of Shipment
                        </label>
                        {editingShipment?.manifest?.access_code && (
                          <span className="text-[10px] text-zinc-400 font-mono">
                            Manifest: <span className="text-indigo-400">{editingShipment.manifest.access_code}</span>
                          </span>
                        )}
                      </div>
                      <input
                        type="date"
                        name="shipment_date"
                        value={formData.shipment_date || formData.date}
                        onChange={(e) => {
                          const val = e.target.value
                          setFormData(prev => ({ ...prev, shipment_date: val, date: val }))
                        }}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-medium"
                      />
                      <p className="text-[10px] text-zinc-500">
                        Updating the date automatically reassigns this shipment to that date's daily manifest.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        {formData.shipping_type === 'SEA' ? <Anchor className="h-3.5 w-3.5 text-cyan-400" /> : <Plane className="h-3.5 w-3.5 text-purple-400" />} Shipping Method
                      </label>
                      <select
                        name="shipping_type"
                        value={formData.shipping_type}
                        onChange={handleInputChange}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-medium"
                      >
                        <option value="AIR" className="bg-zinc-950 text-purple-300">✈️ Air Freight</option>
                        <option value="SEA" className="bg-zinc-950 text-cyan-300">🚢 Sea Shipping</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Shipment Status</label>
                      <select
                        name="shipment_status"
                        value={formData.shipment_status}
                        onChange={handleInputChange}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                      >
                        <option value="PENDING" className="bg-zinc-950">Pending</option>
                        <option value="IN_TRANSIT" className="bg-zinc-950">In Transit</option>
                        <option value="DELIVERED" className="bg-zinc-950">Delivered</option>
                        <option value="CUSTOMS_HOLD" className="bg-zinc-950">Customs Hold</option>
                        <option value="CANCELLED" className="bg-zinc-950">Cancelled</option>
                      </select>
                    </div>
                  </div>

                  {/* Parcel (number input), Packaging (dropdown), Doorstep Delivery & Payment Status */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Package className="h-3.5 w-3.5 text-emerald-400" /> Parcel
                      </label>
                      <input
                        type="number"
                        name="number_of_carton"
                        value={formData.number_of_carton}
                        onChange={(e) => handleParcelCountChange(e.target.value)}
                        placeholder="1"
                        min="1"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 font-medium"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Package className="h-3.5 w-3.5 text-purple-400" /> Packaging
                      </label>
                      <select
                        value={hasPackaging}
                        onChange={(e) => handleHasPackagingToggle(e.target.value as 'YES' | 'NO')}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-purple-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-medium"
                      >
                        <option value="NO" className="bg-zinc-950">No</option>
                        <option value="YES" className="bg-zinc-950">Yes</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Truck className="h-3.5 w-3.5 text-sky-400" /> Doorstep Delivery?
                      </label>
                      <select
                        value={hasDoorstepDelivery}
                        onChange={(e) => handleHasDoorstepToggle(e.target.value as 'YES' | 'NO')}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-sky-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-medium"
                      >
                        <option value="NO" className="bg-zinc-950">No</option>
                        <option value="YES" className="bg-zinc-950">Yes</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Payment Status</label>
                      <select
                        name="payment_status"
                        value={formData.payment_status}
                        onChange={handleInputChange}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                      >
                        <option value="UNPAID" className="bg-zinc-950">Unpaid</option>
                        <option value="PARTIALLY_PAID" className="bg-zinc-950">Partially Paid</option>
                        <option value="PAID" className="bg-zinc-950">Paid</option>
                      </select>
                    </div>
                  </div>

                  {/* Video Link, Promo & Packager */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-zinc-900/50 p-3 rounded-xl border border-zinc-800/80">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <ExternalLink className="h-3.5 w-3.5 text-sky-400" /> Video Link <span className="text-zinc-500 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="url"
                        name="video_link"
                        value={formData.video_link}
                        onChange={handleInputChange}
                        placeholder="https://... (optional)"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-sky-500 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-purple-300 font-semibold flex items-center gap-1">
                        <Tag className="h-3.5 w-3.5 text-purple-400" /> Promo Pricing?
                      </label>
                      <select
                        value={formData.is_promo ? 'YES' : 'NO'}
                        onChange={(e) => handlePromoToggle(e.target.value as 'YES' | 'NO')}
                        className="w-full bg-zinc-900 border border-purple-500/40 focus:border-purple-500 focus:outline-none rounded-lg p-2.5 text-sm text-purple-300 cursor-pointer font-bold"
                      >
                        <option value="NO" className="bg-zinc-950">No (Standard Rate)</option>
                        <option value="YES" className="bg-zinc-950">Yes (Promo Rate)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <UserIcon className="h-3.5 w-3.5 text-indigo-400" /> Packager
                      </label>
                      <input
                        type="text"
                        name="packager"
                        value={formData.packager}
                        onChange={handleInputChange}
                        placeholder="Type packager name manually..."
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-indigo-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-medium"
                      />
                    </div>
                  </div>

                  {/* Manual Promo Fee Overrides when Promo Pricing is active */}
                  {formData.is_promo && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-black text-white p-4 rounded-xl border border-zinc-700 shadow-xl">
                      <div className="space-y-1.5">
                        <label className="text-xs text-white font-bold flex items-center gap-1.5 uppercase tracking-wider">
                          <Package className="h-3.5 w-3.5 text-amber-400" /> Promo Packaging Fee (₦ NGN)
                        </label>
                        <input
                          ref={editPromoPkgRef}
                          autoFocus
                          type="text"
                          inputMode="decimal"
                          name="promo_packaging_fee"
                          value={formData.promo_packaging_fee ?? ''}
                          onChange={handleInputChange}
                          onFocus={(e) => e.target.select()}
                          placeholder={`Std: ₦${((parseInt(formData.number_of_carton) || 0) * orgParcelRate).toLocaleString()}`}
                          className="w-full bg-white text-black font-bold border border-zinc-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-400 focus:outline-none rounded-lg p-2.5 text-sm placeholder-zinc-400 shadow-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs text-white font-bold flex items-center gap-1.5 uppercase tracking-wider">
                          <Truck className="h-3.5 w-3.5 text-amber-400" /> Promo Doorstep Delivery Fee (£ GBP)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          name="promo_doorstep_fee"
                          value={formData.promo_doorstep_fee ?? ''}
                          onChange={handleInputChange}
                          onFocus={(e) => e.target.select()}
                          placeholder={`Std: £${((parseInt(formData.number_of_carton) || 1) * orgDoorstepRate).toLocaleString()}`}
                          className="w-full bg-white text-black font-bold border border-zinc-300 focus:border-amber-500 focus:ring-2 focus:ring-amber-400 focus:outline-none rounded-lg p-2.5 text-sm placeholder-zinc-400 shadow-sm"
                        />
                      </div>
                    </div>
                  )}

                  {(() => {
                    const isPartner = Boolean((formData.partner_id && formData.partner_id !== '') || (formData.partner_name && formData.partner_name.trim() !== ''))
                    const isSea = formData.shipping_type === 'SEA'
                    const isPromo = Boolean(formData.is_promo)
                    const activeExRate = (isCustomPricing && customExchangeRate && !isNaN(parseFloat(customExchangeRate))) ? parseFloat(customExchangeRate) : orgExchangeRate
                    let currentPerKgRate = orgPerKgPrice
                    let rateLabel = ''
                    if (isCustomPricing && customPerKgRate !== '' && !isNaN(parseFloat(customPerKgRate))) {
                      currentPerKgRate = parseFloat(customPerKgRate)
                      rateLabel = '(Custom Rate)'
                    } else if (isPromo && orgPromoRate > 0) {
                      currentPerKgRate = orgPromoRate
                      rateLabel = '(Promo Rate)'
                    } else if (isSea && orgSeaShippingRate > 0) {
                      currentPerKgRate = orgSeaShippingRate
                      rateLabel = '(Sea Shipping Rate)'
                    } else if (isPartner && orgPartnerPerKgPrice > 0) {
                      currentPerKgRate = orgPartnerPerKgPrice
                      rateLabel = '(Partner Rate)'
                    }

                    const weightVal = parseFloat(formData.weight_kg) || 0
                    const isCustomPerKgInNgn = Boolean(isCustomPricing && customPerKgCurrency === 'NGN' && customPerKgRate !== '' && !isNaN(parseFloat(customPerKgRate)))
                    const weightFeeVal = isCustomPerKgInNgn
                      ? weightVal * currentPerKgRate
                      : weightVal * currentPerKgRate * activeExRate

                    let packagingFeeVal = 0
                    const parcelsForPackaging = (parseInt(formData.number_of_carton) || 1)
                    if (hasPackaging === 'YES') {
                      if (isCustomPricing && customPackagingFee !== '' && !isNaN(parseFloat(customPackagingFee))) {
                        packagingFeeVal = parcelsForPackaging * (parseFloat(customPackagingFee) || 0)
                      } else if (isPromo && formData.promo_packaging_fee !== undefined && formData.promo_packaging_fee !== null && String(formData.promo_packaging_fee) !== '') {
                        packagingFeeVal = parcelsForPackaging * (parseFloat(String(formData.promo_packaging_fee)) || 0)
                      } else {
                        packagingFeeVal = parcelsForPackaging * orgParcelRate
                      }
                    }

                    let doorstepFeeVal = 0
                    if (hasDoorstepDelivery === 'YES') {
                      const parcelsForDoorstep = (parseInt(formData.number_of_carton) || 1)
                      if (isCustomPricing && customDoorstepFee !== '' && !isNaN(parseFloat(customDoorstepFee))) {
                        doorstepFeeVal = parcelsForDoorstep * (parseFloat(customDoorstepFee) || 0) * activeExRate
                      } else if (isPromo && formData.promo_doorstep_fee !== undefined && formData.promo_doorstep_fee !== null && String(formData.promo_doorstep_fee) !== '') {
                        doorstepFeeVal = parcelsForDoorstep * (parseFloat(String(formData.promo_doorstep_fee)) || 0) * activeExRate
                      } else {
                        doorstepFeeVal = parcelsForDoorstep * orgDoorstepRate * activeExRate
                      }
                    }

                    const extraChargesNgn = formData.currency === 'GBP' ? ((parseFloat(formData.extra_charges) || 0) * activeExRate) : (parseFloat(formData.extra_charges) || 0)
                    const subtotalVal = packagingFeeVal + doorstepFeeVal + weightFeeVal + extraChargesNgn
                    const discountVal = (subtotalVal * (parseFloat(formData.discount_percentage) || 0)) / 100

                    return (hasPackaging === 'YES' || hasDoorstepDelivery === 'YES' || weightVal > 0 || (parseFloat(formData.discount_percentage) || 0) > 0 || isCustomPricing) && (
                      <div className="bg-black border border-zinc-800 p-3.5 rounded-xl space-y-2 text-white shadow-sm">
                        {isCustomPricing && (
                          <div className="flex items-center justify-between pb-1 border-b border-zinc-800 text-[11px]">
                            <span className="flex items-center gap-1.5 font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md">
                              <Sliders className="h-3 w-3" /> Custom Pricing Mode Active
                            </span>
                            <span className="text-zinc-400 font-mono text-[10px]">
                              Rate: £1 = ₦{activeExRate.toLocaleString()}
                            </span>
                          </div>
                        )}
                        <div className="text-xs text-white space-y-1.5 pt-1">
                          {hasPackaging === 'YES' && (packagingFeeVal > 0 || isPromo || isCustomPricing) && (
                            <div className="flex justify-between text-white font-medium">
                              <span>Packaging Fee {isCustomPricing && customPackagingFee ? `(${parcelsForPackaging} × ₦${(parseFloat(customPackagingFee) || 0).toLocaleString()} [Custom])` : isPromo && formData.promo_packaging_fee ? `(${parcelsForPackaging} × ₦${(parseFloat(String(formData.promo_packaging_fee)) || 0).toLocaleString()} [Promo])` : `(${parcelsForPackaging} × ₦${orgParcelRate.toLocaleString()})`}:</span>
                              <span className="font-semibold text-white">₦{packagingFeeVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {hasDoorstepDelivery === 'YES' && (doorstepFeeVal > 0 || isPromo || isCustomPricing) && (
                            <div className="flex justify-between text-white font-medium">
                              <span>Doorstep Delivery Fee {isCustomPricing && customDoorstepFee ? `(${(parseInt(formData.number_of_carton) || 1)} parcel(s) × £${(parseFloat(customDoorstepFee) || 0).toLocaleString()} @ ₦${activeExRate.toLocaleString()}/£ [Custom])` : isPromo && formData.promo_doorstep_fee ? '(Promo Override)' : `(${(parseInt(formData.number_of_carton) || 1)} parcel(s) × £${orgDoorstepRate.toLocaleString()} @ ₦${orgExchangeRate.toLocaleString()}/£)`}:</span>
                              <span className="font-semibold text-white">₦{doorstepFeeVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {weightVal > 0 && currentPerKgRate > 0 && (
                            <div className="flex justify-between text-white font-medium">
                              <span>
                                {isCustomPricing ? 'Weight Fee (Custom)' : isPromo ? 'Promo Shipping Fee' : isSea ? 'Sea Shipping Fee' : 'Weight Fee'} ({formData.weight_kg} kg × {isCustomPerKgInNgn ? `₦${currentPerKgRate.toLocaleString()}` : `£${currentPerKgRate.toLocaleString()}`} {rateLabel}{!isCustomPerKgInNgn ? ` @ ₦${activeExRate.toLocaleString()}/£` : ''}):
                              </span>
                              <span className="font-semibold text-white">₦{weightFeeVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {extraChargesNgn > 0 && (
                            <div className="flex justify-between text-white font-medium">
                              <span>Extra Charges:</span>
                              <span className="font-semibold text-white">₦{extraChargesNgn.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {(parseFloat(formData.discount_percentage) || 0) > 0 && (
                            <div className="flex justify-between text-white font-medium border-t border-zinc-800 pt-1.5">
                              <span>Discount ({formData.discount_percentage}%):</span>
                              <span className="font-semibold text-white">-₦{discountVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                            </div>
                          )}
                        </div>
                        <div className="border-t border-zinc-800 pt-2 flex justify-between text-sm font-bold text-white">
                          <span>Calculated Total:</span>
                          <span className="font-bold text-white">₦{Math.max(0, subtotalVal - discountVal).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                        </div>
                      </div>
                    )
                  })()}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Invoice Number</label>
                      <input
                        type="text"
                        name="invoice_number"
                        value={formData.invoice_number}
                        onChange={handleInputChange}
                        placeholder="e.g. MINT-SEP-FRI-1001 (Auto if blank)"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Tag className="h-3.5 w-3.5 text-emerald-400" /> Delivery Company Tracking Number
                      </label>
                      <input
                        type="text"
                        name="dpd_tracking_number"
                        value={formData.dpd_tracking_number}
                        onChange={handleInputChange}
                        placeholder="e.g. DPD-883920, FedEx-123, UPS-456"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <CreditCard className="h-3.5 w-3.5 text-amber-400" /> Payment Reference Number
                      </label>
                      <input
                        type="text"
                        name="payment_reference_number"
                        value={formData.payment_reference_number}
                        onChange={handleInputChange}
                        placeholder="e.g. PAY-998823"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600 font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <Handshake className="h-3.5 w-3.5 text-indigo-400" /> Partner Assignment
                      </label>
                      <select
                        value={formData.partner_id}
                        onChange={(e) => handlePartnerSelect(e.target.value)}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                      >
                        <option value="" className="bg-zinc-950">Select Partner (Optional)</option>
                        {partnersList.map(p => (
                          <option key={p.id} value={p.id} className="bg-zinc-950">
                            {p.first_name} {p.last_name === '.' ? '' : p.last_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: PACKAGE DETAILS */}
              {activeTab === 'package' && (
                <div className="space-y-4">
                  {/* Items Received & Items Shipped */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Item Received</label>
                      <textarea
                        name="item_received"
                        value={formData.item_received}
                        onChange={handleInputChange}
                        rows={2}
                        placeholder="List items received at warehouse..."
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Items Shipped</label>
                      <textarea
                        name="items_shipped"
                        value={formData.items_shipped}
                        onChange={handleInputChange}
                        rows={2}
                        placeholder="List items shipped in transit..."
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>
                  </div>

                  {/* Items Received at Destination & Tracking ID */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Items Recieved (At Destination)</label>
                      <textarea
                        name="items_recieved"
                        value={formData.items_recieved}
                        onChange={handleInputChange}
                        rows={2}
                        placeholder="List items verified upon arrival..."
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>
                  </div>

                  {/* Weight (kg), Declared Value, Extra Charges & Recorded By */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Weight (kg)</label>
                      <input
                        type="number"
                        step="0.01"
                        name="weight_kg"
                        value={formData.weight_kg}
                        onChange={handleInputChange}
                        placeholder="0.00"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold">Declared Value</label>
                      <input
                        type="number"
                        step="0.01"
                        name="value"
                        value={formData.value}
                        onChange={handleInputChange}
                        placeholder="0.00"
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-amber-400 font-semibold flex items-center gap-1">
                        <Coins className="h-3.5 w-3.5 text-amber-400" /> Extra Charges
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        name="extra_charges"
                        value={formData.extra_charges}
                        onChange={handleInputChange}
                        placeholder="0.00"
                        className="w-full bg-zinc-900 border border-amber-500/30 focus:border-amber-500 focus:outline-none rounded-lg p-2.5 text-sm text-amber-200 placeholder-zinc-600 font-medium"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs text-zinc-300 font-semibold flex items-center gap-1">
                        <UserIcon className="h-3.5 w-3.5 text-zinc-400" /> Recorded By (Staff)
                      </label>
                      <select
                        name="recorded_by_id"
                        value={formData.recorded_by_id}
                        onChange={handleInputChange}
                        className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                      >
                        <option value="" className="bg-zinc-950">Select Staff Member</option>
                        {usersData?.map(u => (
                          <option key={u.id} value={u.id} className="bg-zinc-950">
                            {u.first_name} {u.last_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Special Note */}
                  <div className="space-y-1.5">
                    <label className="text-xs text-zinc-300 font-semibold">Special Note</label>
                    <textarea
                      name="note"
                      value={formData.note}
                      onChange={handleInputChange}
                      rows={2}
                      placeholder="Add any special handling instructions or notes..."
                      className="w-full bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 placeholder-zinc-600"
                    />
                  </div>

                  {/* Currency, Conversion Rate, Discount & Auto Currency Conversion Fields (Last Card on Package Details) */}
                  <div className="bg-zinc-900/60 p-3.5 rounded-xl border border-zinc-800 space-y-3 mt-4">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b border-zinc-800 pb-2.5">
                      <div>
                        <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider flex items-center gap-1.5">
                          <DollarSign className="h-4 w-4 text-emerald-400" /> Currency & Pricing Configuration
                        </span>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          {isCustomPricing ? 'Custom Pricing Mode Active (overriding default rates)' : `Configured Rate: £1 = ₦${orgExchangeRate.toLocaleString()}`}
                        </p>
                      </div>

                      {/* Custom Pricing Toggle */}
                      <div className="flex items-center gap-2 bg-zinc-950/80 px-3 py-1.5 rounded-lg border border-zinc-800">
                        <span className="text-xs font-semibold text-zinc-300">
                          Custom Pricing:
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCustomPricingToggle(!isCustomPricing)}
                          className={`relative inline-flex h-5 w-10 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                            isCustomPricing ? 'bg-emerald-600' : 'bg-zinc-700'
                          }`}
                          role="switch"
                          aria-checked={isCustomPricing}
                        >
                          <span
                            aria-hidden="true"
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                              isCustomPricing ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                        <span className={`text-[11px] font-bold ${isCustomPricing ? 'text-emerald-400' : 'text-zinc-500'}`}>
                          {isCustomPricing ? 'ON (Manual)' : 'OFF (Default)'}
                        </span>
                      </div>
                    </div>

                    {isCustomPricing && (
                      <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3 space-y-2.5 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                            <Sliders className="h-3.5 w-3.5" /> Itemized Custom Rates Override
                          </div>
                          <span className="text-[10px] text-zinc-400">
                            Custom values override organization defaults for this shipment
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                              <span>Price / Kg</span>
                              <span className="text-[10px] text-zinc-500 font-normal">
                                Org: {customPerKgCurrency === 'NGN' ? `₦${Math.round(orgPerKgPrice * orgExchangeRate).toLocaleString()}` : `£${orgPerKgPrice}`}
                              </span>
                            </label>
                            <div className="flex rounded-lg border border-zinc-700 focus-within:border-emerald-500 overflow-hidden bg-zinc-900">
                              <input
                                type="number"
                                step={customPerKgCurrency === 'NGN' ? '100' : '0.01'}
                                value={customPerKgRate}
                                onChange={(e) => handleCustomPerKgChange(e.target.value)}
                                placeholder={customPerKgCurrency === 'NGN' ? `e.g. ${Math.round(orgPerKgPrice * orgExchangeRate)}` : `e.g. ${orgPerKgPrice || '3.90'}`}
                                style={{ color: '#000000' }}
                                className="w-full bg-zinc-900 p-2 text-xs text-black placeholder:text-black placeholder-black font-mono font-medium custom-pricing-input focus:outline-none flex-1 min-w-0"
                              />
                              <select
                                value={customPerKgCurrency}
                                onChange={(e) => handleCustomPerKgCurrencyChange(e.target.value as 'GBP' | 'NGN')}
                                aria-label="Price per Kg currency"
                                title="Choose currency symbol: £ or ₦"
                                className="bg-zinc-800 text-emerald-400 text-xs font-bold px-2 py-2 border-l border-zinc-700 focus:outline-none cursor-pointer hover:bg-zinc-700/80 transition-colors shrink-0"
                              >
                                <option value="GBP" className="bg-zinc-900 text-zinc-100">£</option>
                                <option value="NGN" className="bg-zinc-900 text-zinc-100">₦</option>
                              </select>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                              <span>Packaging / Carton (₦)</span>
                              <span className="text-[10px] text-zinc-500 font-normal">Org: ₦{orgParcelRate}</span>
                            </label>
                            <input
                              type="number"
                              step="100"
                              value={customPackagingFee}
                              onChange={(e) => handleCustomPkgFeeChange(e.target.value)}
                              placeholder={`e.g. ${orgParcelRate || '3000'}`}
                              style={{ color: '#000000' }}
                              className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs text-black placeholder:text-black placeholder-black font-mono font-medium custom-pricing-input"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                              <span>Doorstep Delivery (£)</span>
                              <span className="text-[10px] text-zinc-500 font-normal">Org: £{orgDoorstepRate}</span>
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              value={customDoorstepFee}
                              onChange={(e) => handleCustomDsFeeChange(e.target.value)}
                              placeholder={`e.g. ${orgDoorstepRate || '15.00'}`}
                              style={{ color: '#000000' }}
                              className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs text-black placeholder:text-black placeholder-black font-mono font-medium custom-pricing-input"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold text-zinc-300 flex items-center justify-between">
                              <span>Exchange Rate (₦ / £)</span>
                              <span className="text-[10px] text-zinc-500 font-normal">Org: ₦{orgExchangeRate}</span>
                            </label>
                            <input
                              type="number"
                              step="1"
                              value={customExchangeRate}
                              onChange={(e) => handleCustomExRateChange(e.target.value)}
                              placeholder={`e.g. ${orgExchangeRate || '2000'}`}
                              style={{ color: '#000000' }}
                              className="w-full bg-zinc-900 border border-zinc-700 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs text-black placeholder:text-black placeholder-black font-mono font-medium custom-pricing-input"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold" style={{ color: '#0f0000' }}>Primary Currency</label>
                        <select
                          name="currency"
                          value={formData.currency}
                          onChange={(e) => {
                            handleInputChange(e)
                            if (e.target.value === 'GBP' && amountGbp) {
                              setFormData(prev => ({ ...prev, amount: amountGbp, conversion_rate: String(orgExchangeRate) }))
                            } else if (e.target.value === 'NGN' && amountNgn) {
                              setFormData(prev => ({ ...prev, amount: amountNgn, conversion_rate: '1.0000' }))
                            }
                          }}
                          style={{ backgroundColor: '#f7f5f5', color: '#0f0000' }}
                          className="w-full border border-zinc-300 focus:border-emerald-600 focus:outline-none rounded-lg p-2 text-xs font-bold cursor-pointer"
                        >
                          <option value="NGN" className="bg-[#f7f5f5] text-[#0f0000]">NGN (₦)</option>
                          <option value="GBP" className="bg-[#f7f5f5] text-[#0f0000]">GBP (£)</option>
                          <option value="USD" className="bg-[#f7f5f5] text-[#0f0000]">USD ($)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold" style={{ color: '#0f0000' }}>Amount (NGN ₦)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={amountNgn}
                          onChange={(e) => handleAmountNgnChange(e.target.value)}
                          placeholder="0.00"
                          style={{ backgroundColor: '#f7f5f5', color: '#0f0000' }}
                          className="w-full border border-zinc-300 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs font-bold placeholder-zinc-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold" style={{ color: '#0f0000' }}>Amount (GBP £)</label>
                        <input
                          type="number"
                          step="0.01"
                          value={amountGbp}
                          onChange={(e) => handleAmountGbpChange(e.target.value)}
                          placeholder="0.00"
                          style={{ backgroundColor: '#f7f5f5', color: '#0f0000' }}
                          className="w-full border border-zinc-300 focus:border-blue-500 focus:outline-none rounded-lg p-2 text-xs font-bold placeholder-zinc-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold" style={{ color: '#0f0000' }}>Discount (%)</label>
                        <input
                          type="number"
                          name="discount_percentage"
                          step="0.01"
                          min="0"
                          max="100"
                          value={formData.discount_percentage}
                          onChange={handleInputChange}
                          placeholder="e.g. 10"
                          style={{ backgroundColor: '#f7f5f5', color: '#0f0000' }}
                          className="w-full border border-zinc-300 focus:border-emerald-500 focus:outline-none rounded-lg p-2 text-xs font-bold placeholder-zinc-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Modal Actions */}
              <div className="pt-4 border-t border-zinc-900 flex justify-between items-center">
                {activeTab === 'shipment' ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab('package')}
                    className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer"
                  >
                    Next: Package Details
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab('shipment')}
                    className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer"
                  >
                    Back to Shipment Details
                  </button>
                )}

                <div className="flex items-center gap-3">
                  {editingShipment && (
                    <button
                      type="button"
                      onClick={() => {
                        const trackingOrInv = editingShipment.invoice_number || editingShipment.tracking_id || 'this shipment'
                        requestDeleteShipment(editingShipment.id, trackingOrInv)
                      }}
                      className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditShipmentModalOpen(false)
                      setEditingShipment(null)
                    }}
                    className="px-4 py-2 rounded-lg border border-zinc-800 text-zinc-300 hover:bg-zinc-900 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updateShipmentMutation.isPending}
                    className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-lg shadow-amber-600/20 cursor-pointer flex items-center gap-2 disabled:opacity-50"
                  >
                    {updateShipmentMutation.isPending && (
                      <span className="h-3.5 w-3.5 rounded-full border border-white border-t-transparent animate-spin"></span>
                    )}
                    Update Shipment
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT ESCALATION MODAL */}
      {isEditEscalationModalOpen && editingEscalation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-md bg-black/75 p-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col">
            <div className="px-6 py-4 border-b border-zinc-900 flex justify-between items-center bg-zinc-900/40">
              <div className="flex items-center gap-2">
                <Edit3 className="h-5 w-5 text-amber-400" />
                <h3 className="text-md font-bold text-white">Edit Escalation</h3>
              </div>
              <button
                onClick={() => {
                  setIsEditEscalationModalOpen(false)
                  setEditingEscalation(null)
                }}
                className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleEditEscalationSubmit}
              className="p-6 space-y-4 flex-1 overflow-y-auto max-h-[75vh]"
            >
              {escalationFormError && (
                <div className="bg-red-500/10 border border-red-500/20 p-3 rounded-lg text-red-400 text-xs flex items-center gap-2">
                  <AlertCircle className="h-4.5 w-4.5 flex-shrink-0" />
                  <span>{escalationFormError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold">Date</label>
                  <input
                    type="date"
                    value={escalationFormData.date}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, date: e.target.value }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold">Customer / Contact Name</label>
                  <input
                    type="text"
                    value={escalationFormData.customer_name}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, customer_name: e.target.value }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold">Escalation Type</label>
                  <select
                    value={escalationFormData.escalation_type}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, escalation_type: e.target.value as any }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer"
                  >
                    <option value="DELAY">Delay in Delivery</option>
                    <option value="DAMAGED_GOODS">Damaged Goods</option>
                    <option value="MISSING_ITEM">Missing Item</option>
                    <option value="BILLING_ISSUE">Billing Issue</option>
                    <option value="CUSTOMS_HOLD">Customs Hold</option>
                    <option value="WRONG_DELIVERY">Wrong Delivery</option>
                    <option value="OTHER">Other Issue</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold">Priority Level</label>
                  <select
                    value={escalationFormData.priority}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, priority: e.target.value as any }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-bold"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="URGENT">URGENT</option>
                  </select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs text-zinc-300 font-semibold">Complaint Summary *</label>
                  <textarea
                    rows={3}
                    required
                    value={escalationFormData.complaint_summary}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, complaint_summary: e.target.value }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-300 font-semibold">Status</label>
                  <select
                    value={escalationFormData.status}
                    onChange={(e) => setEscalationFormData(prev => ({ ...prev, status: e.target.value as any }))}
                    className="w-full bg-zinc-900 border border-zinc-800 focus:border-red-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200 cursor-pointer font-bold"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                </div>

                <div className="space-y-1.5 sm:col-span-2 border-t border-zinc-900 pt-3">
                  <label className="text-xs text-zinc-300 font-semibold">Resolution Details & Resolution Date</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <textarea
                      rows={2}
                      value={escalationFormData.resolution}
                      onChange={(e) => setEscalationFormData(prev => ({ ...prev, resolution: e.target.value }))}
                      className="sm:col-span-2 bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                    />
                    <input
                      type="date"
                      value={escalationFormData.resolution_date}
                      onChange={(e) => setEscalationFormData(prev => ({ ...prev, resolution_date: e.target.value }))}
                      className="bg-zinc-900 border border-zinc-800 focus:border-emerald-600 focus:outline-none rounded-lg p-2.5 text-sm text-zinc-200"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-900 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => {
                    const identifier = editingEscalation.customer_name || editingEscalation.complaint_summary || 'this record'
                    requestDeleteEscalation(editingEscalation.id, identifier)
                  }}
                  className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete Escalation
                </button>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditEscalationModalOpen(false)
                      setEditingEscalation(null)
                    }}
                    className="px-4 py-2 rounded-lg border border-zinc-800 text-zinc-300 hover:bg-zinc-900 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updateEscalationMutation.isPending}
                    className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-lg shadow-amber-600/20 cursor-pointer flex items-center gap-2 disabled:opacity-50"
                  >
                    {updateEscalationMutation.isPending && (
                      <span className="h-3.5 w-3.5 rounded-full border border-white border-t-transparent animate-spin"></span>
                    )}
                    Update Escalation
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      </div>

      {/* Shipment Saved Success & Daily Manifest Modal */}
      {isSuccessModalOpen && createdShipmentSuccessData && (
        <div
          onClick={() => setIsSuccessModalOpen(false)}
          className="fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-sm p-4 flex items-center justify-center animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-zinc-950 border border-zinc-800 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden p-6 space-y-5 relative"
          >
            {/* Top Header */}
            <div className="flex items-start gap-3.5">
              <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center flex-shrink-0">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-black text-white tracking-tight">Shipment Saved Successfully!</h3>
                <p className="text-xs text-zinc-400">
                  Shipment for <span className="font-semibold text-zinc-200">{createdShipmentSuccessData.shipment.receiver_name}</span> has been processed.
                </p>
              </div>
            </div>

            {/* Shipment Overview Card */}
            <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-zinc-500 font-semibold uppercase tracking-wider text-[10px]">Invoice / Tracking ID</span>
                <span className="font-mono font-bold text-emerald-400">{createdShipmentSuccessData.shipment.invoice_number || createdShipmentSuccessData.shipment.tracking_id}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-zinc-500 font-semibold uppercase tracking-wider text-[10px]">Shipment Date</span>
                <span className="font-medium text-zinc-300">{createdShipmentSuccessData.shipment.shipment_date || createdShipmentSuccessData.shipment.date || 'Today'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-zinc-500 font-semibold uppercase tracking-wider text-[10px]">Parcels & Weight</span>
                <span className="font-medium text-zinc-300">{createdShipmentSuccessData.shipment.number_of_carton || 1} Parcel(s) • {createdShipmentSuccessData.shipment.weight_kg || 0} kg</span>
              </div>
            </div>

            {/* Daily Manifest Section */}
            {(() => {
              const effectiveManifestCode = createdShipmentSuccessData.manifestCode || createdShipmentSuccessData.shipment?.manifest?.access_code || (selectedInvoiceForModal as any)?.manifest?.access_code || null
              if (effectiveManifestCode) {
                return (
                  <div className="bg-gradient-to-br from-indigo-950/80 to-purple-950/80 border border-indigo-500/30 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-indigo-400" />
                        <span className="text-xs font-bold text-indigo-200">Daily Shipment Manifest Code</span>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-black bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 uppercase">Linked</span>
                    </div>

                    <div className="flex items-center justify-between bg-black/50 border border-indigo-500/30 rounded-lg p-2.5">
                      <span className="font-mono text-sm font-black text-indigo-100 tracking-wider">
                        {effectiveManifestCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(effectiveManifestCode)
                          alert(`Manifest access code '${effectiveManifestCode}' copied!`)
                        }}
                        className="px-2.5 py-1 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 border border-indigo-500/30 rounded text-xs font-semibold transition cursor-pointer"
                      >
                        Copy Code
                      </button>
                    </div>

                    <p className="text-[11px] text-indigo-300/80 leading-relaxed">
                      Shipments sharing date ({createdShipmentSuccessData.shipment.shipment_date || createdShipmentSuccessData.shipment.date}) belong to this daily manifest.
                    </p>

                    <a
                      href={`/manifest/${effectiveManifestCode}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 cursor-pointer"
                    >
                      <span>Open Day's Manifest Tracking Page</span>
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </div>
                )
              }
              return (
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-400">
                  Daily Manifest code linked to shipment date ({createdShipmentSuccessData.shipment.shipment_date || createdShipmentSuccessData.shipment.date || 'Today'})
                </div>
              )
            })()}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedShipmentForLabels(createdShipmentSuccessData.shipment)
                  setIsThermalLabelModalOpen(true)
                }}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-indigo-600/20 cursor-pointer flex items-center gap-1.5"
              >
                <Printer className="h-3.5 w-3.5" /> Print Shipping Labels
              </button>
              {selectedInvoiceForModal && (
                <button
                  type="button"
                  onClick={() => {
                    setIsSuccessModalOpen(false)
                    setIsInvoiceReceiptModalOpen(true)
                  }}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                >
                  <FileText className="h-3.5 w-3.5 text-sky-400" /> View Invoice / Receipt
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsSuccessModalOpen(false)}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-emerald-600/20 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mintana Printable Invoice / Receipt Modal */}
      <MintanaInvoiceReceiptModal
        invoice={selectedInvoiceForModal}
        manifestCode={createdShipmentSuccessData?.manifestCode || (selectedInvoiceForModal as any)?.manifest?.access_code || null}
        isOpen={isInvoiceReceiptModalOpen}
        autoPrint={autoPrintInvoiceModal}
        onClose={() => {
          setIsInvoiceReceiptModalOpen(false)
          setAutoPrintInvoiceModal(false)
        }}
      />

      {/* Shipment Thermal Label Modal */}
      {isThermalLabelModalOpen && selectedShipmentForLabels && (
        <ShipmentThermalLabelModal
          isOpen={isThermalLabelModalOpen}
          onClose={() => {
            setIsThermalLabelModalOpen(false)
            setSelectedShipmentForLabels(null)
          }}
          shipment={selectedShipmentForLabels}
          onDelete={(shipment) => {
            deleteShipmentMutation.mutate(shipment.id)
          }}
        />
      )}

      {/* Delete Confirmation Dialog (<dialog>) */}
      <DeleteConfirmDialog
        isOpen={deleteConfirmState.isOpen}
        title={deleteConfirmState.title}
        message={deleteConfirmState.message}
        errorMessage={deleteConfirmState.errorMessage}
        isDeleting={deleteShipmentMutation.isPending || deleteEscalationMutation.isPending}
        onConfirm={deleteConfirmState.onConfirm}
        onCancel={closeDeleteDialog}
      />
    </>
  )
}

