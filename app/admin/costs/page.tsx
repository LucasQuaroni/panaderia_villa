'use client'

import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  Package, Calculator, Plus, Pencil, Trash2, Save, X,
  TrendingUp, ChevronDown, ChevronRight, Search, AlertTriangle, RefreshCw, Target,
} from 'lucide-react'
import { markupForPrice, priceFromMarkup, roundUpTo100 } from '@/lib/money'

interface RawMaterial {
  id: string
  name: string
  unit: string
  unit_price: number
  supplier: string | null
}

interface RecipeItem {
  id: string
  recipe_id: string
  raw_material_id: string
  quantity: number
  raw_material?: RawMaterial
}

interface Recipe {
  id: string
  product_id: string
  yield_qty: number
  markup_pct: number
  notes: string | null
  items: RecipeItem[]
}

interface Product {
  id: string
  name: string
  unit: string
  price: number | null
  manual_price: boolean
}

const UNITS = ['kg', 'gramo', 'litro', 'ml', 'unidad', 'docena']

export default function AdminCostsPage() {
  const supabase = createClient()
  const [tab, setTab] = useState<'materials' | 'recipes'>('materials')

  // Materials
  const [materials, setMaterials] = useState<RawMaterial[]>([])
  const [matLoading, setMatLoading] = useState(true)
  const [editingMat, setEditingMat] = useState<Partial<RawMaterial> | null>(null)
  const [isNewMat, setIsNewMat] = useState(false)
  const [matSearch, setMatSearch] = useState('')

  // Recipes
  const [products, setProducts] = useState<Product[]>([])
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [recLoading, setRecLoading] = useState(true)
  const [expandedRecipe, setExpandedRecipe] = useState<string | null>(null)
  const [editingRecipe, setEditingRecipe] = useState<Partial<Recipe> | null>(null)
  const [recipeItems, setRecipeItems] = useState<Partial<RecipeItem>[]>([])
  const [isNewRecipe, setIsNewRecipe] = useState(false)
  const [recipeSearch, setRecipeSearch] = useState('')
  const [productName, setProductName] = useState('')          // nombre del producto (permite crear al vuelo)
  const [saleMode, setSaleMode] = useState<'kg' | 'unidad'>('unidad') // modalidad de venta de la receta
  const [manualPrice, setManualPrice] = useState(false)
  const [manualPriceValue, setManualPriceValue] = useState('')
  const [savingRecipe, setSavingRecipe] = useState(false)
  const [recipeError, setRecipeError] = useState('')
  const [targetPrice, setTargetPrice] = useState('')
  const [targetError, setTargetError] = useState('')
  const [applyingPrices, setApplyingPrices] = useState(false)
  const [priceMessage, setPriceMessage] = useState('')

  const fetchMaterials = useCallback(async () => {
    const { data } = await supabase.from('raw_materials').select('*').order('name')
    setMaterials(data ?? [])
    setMatLoading(false)
  }, [supabase])

  const fetchRecipes = useCallback(async () => {
    const [recRes, prodRes] = await Promise.all([
      supabase.from('recipes').select(`*, items:recipe_items(*, raw_material:raw_materials(*))`).order('created_at'),
      supabase.from('products').select('id, name, unit, price, manual_price').eq('active', true).order('name'),
    ])
    const availableProducts = (prodRes.data ?? []) as Product[]
    const availableIds = new Set(availableProducts.map((product) => product.id))
    setRecipes(((recRes.data ?? []) as Recipe[]).filter((recipe) => availableIds.has(recipe.product_id)))
    setProducts(availableProducts)
    setRecLoading(false)
  }, [supabase])

  useEffect(() => { fetchMaterials() }, [fetchMaterials])
  useEffect(() => { fetchRecipes() }, [fetchRecipes])

  // ── Materials CRUD ────────────────────────────────────────────────────────────
  const openNewMat = () => {
    setEditingMat({ name: '', unit: 'kg', unit_price: undefined, supplier: '' })
    setIsNewMat(true)
  }
  const openEditMat = (m: RawMaterial) => { setEditingMat({ ...m }); setIsNewMat(false) }
  const closeMat = () => setEditingMat(null)

  const saveMat = async () => {
    if (!editingMat?.name) return
    if (isNewMat) {
      await supabase.from('raw_materials').insert({
        name: editingMat.name,
        unit: editingMat.unit,
        unit_price: editingMat.unit_price ?? 0,
        supplier: editingMat.supplier,
      })
    } else {
      await supabase.from('raw_materials').update({
        name: editingMat.name,
        unit: editingMat.unit,
        unit_price: editingMat.unit_price ?? 0,
        supplier: editingMat.supplier,
      }).eq('id', editingMat.id!)
    }
    await fetchMaterials()
    await fetchRecipes() // re-fetch recipes because costs change
    closeMat()
  }

  const deleteMat = async (id: string) => {
    if (!confirm('¿Eliminar esta materia prima?')) return
    await supabase.from('raw_materials').delete().eq('id', id)
    await fetchMaterials()
  }

  // ── Cost calculation ──────────────────────────────────────────────────────────
  const calcRecipeCost = (recipe: Recipe): number => {
    return (recipe.items ?? []).reduce((sum, item) => {
      const mat = item.raw_material
      if (!mat) return sum
      return sum + item.quantity * mat.unit_price
    }, 0)
  }

  const calcSuggestedPrice = (recipe: Recipe): number => {
    const cost = calcRecipeCost(recipe)
    const perUnit = recipe.yield_qty > 0 ? cost / recipe.yield_qty : cost
    return priceFromMarkup(perUnit, Number(recipe.markup_pct))
  }

  // ── Recipes CRUD ──────────────────────────────────────────────────────────────
  const openNewRecipe = () => {
    setRecipeError('')
    setEditingRecipe({
      product_id: '',
      yield_qty: 1,
      markup_pct: 300,
      notes: '',
    })
    setProductName('')
    setSaleMode('unidad')
    setManualPrice(false)
    setManualPriceValue('')
    setTargetPrice('')
    setTargetError('')
    setRecipeItems([{ raw_material_id: '', quantity: 1 }])
    setIsNewRecipe(true)
  }

  const openEditRecipe = (r: Recipe) => {
    setRecipeError('')
    setEditingRecipe({ ...r })
    const prod = products.find(p => p.id === r.product_id)
    setProductName(prod?.name ?? '')
    setSaleMode(prod?.unit === 'kg' ? 'kg' : 'unidad')
    setManualPrice(prod?.manual_price ?? false)
    setManualPriceValue(prod?.price === null || prod?.price === undefined ? '' : String(prod.price))
    setTargetPrice('')
    setTargetError('')
    setRecipeItems(r.items.map(i => ({ ...i })))
    setIsNewRecipe(false)
  }

  const closeRecipe = () => setEditingRecipe(null)

  const addRecipeItem = () => setRecipeItems(prev => [...prev, { raw_material_id: '', quantity: 1 }])
  const removeRecipeItem = (idx: number) => setRecipeItems(prev => prev.filter((_, i) => i !== idx))
  const updateRecipeItem = (idx: number, field: string, value: string | number | undefined) => {
    setRecipeItems(prev => prev.map((item, i) => i === idx ? { ...item, [field]: value } : item))
  }

  const saveRecipe = async () => {
    if (!editingRecipe) return
    setRecipeError('')
    setSavingRecipe(true)

    const typedProductName = productName.trim()
    if (!typedProductName) {
      setRecipeError('Ingresá un nombre para la receta.')
      setSavingRecipe(false)
      return
    }

    const typedManualPrice = Number(manualPriceValue.replace(',', '.'))
    if (manualPrice && (!Number.isFinite(typedManualPrice) || typedManualPrice <= 0)) {
      setRecipeError('Ingresá un precio manual mayor que cero.')
      setSavingRecipe(false)
      return
    }
    const typedMarkup = editingRecipe.markup_pct ?? 300
    if (!Number.isFinite(typedMarkup) || typedMarkup < 0 || typedMarkup >= 10000) {
      setRecipeError('Ingresá un margen entre 0% y 9999,99%.')
      setSavingRecipe(false)
      return
    }
    // La base guarda el margen con dos decimales (ej.: 265,75%).
    const markupPct = Math.round(typedMarkup * 100) / 100

    // Resolver el producto: usar el existente o crearlo al vuelo por nombre.
    let productId = editingRecipe.product_id
    if (isNewRecipe) {
      const match = products.find(p => p.name.toLowerCase() === typedProductName.toLowerCase())
      if (match) {
        if (recipes.some((recipe) => recipe.product_id === match.id)) {
          setRecipeError('Ese producto ya tiene una receta. Editá la receta existente.')
          setSavingRecipe(false)
          return
        }
        productId = match.id
      } else {
        const { data: newProd, error: productError } = await supabase.from('products').insert({
          name: typedProductName,
          unit: saleMode,
          manual_price: manualPrice,
          active: true,
        }).select().single()
        if (productError) { setRecipeError(productError.message); setSavingRecipe(false); return }
        productId = newProd?.id
      }
    } else {
      const duplicate = products.find(product => product.id !== productId && product.name.toLowerCase() === typedProductName.toLowerCase())
      if (duplicate) {
        setRecipeError(`Ya existe otro producto llamado “${duplicate.name}”. Elegí un nombre diferente.`)
        setSavingRecipe(false)
        return
      }
    }
    if (!productId) { setRecipeError('Toda receta debe tener un producto asociado.'); setSavingRecipe(false); return }

    let recipeId = editingRecipe.id

    if (isNewRecipe) {
      const { data, error: insertError } = await supabase.from('recipes').insert({
        product_id: productId,
        yield_qty: editingRecipe.yield_qty ?? 1,
        markup_pct: markupPct,
        notes: editingRecipe.notes,
      }).select().single()
      if (insertError) { setRecipeError(insertError.message); setSavingRecipe(false); return }
      recipeId = data?.id
    } else {
      const { error: updateError } = await supabase.from('recipes').update({
        product_id: productId,
        yield_qty: editingRecipe.yield_qty ?? 1,
        markup_pct: markupPct,
        notes: editingRecipe.notes,
        updated_at: new Date().toISOString(),
      }).eq('id', recipeId!)
      if (updateError) { setRecipeError(updateError.message); setSavingRecipe(false); return }
      await supabase.from('recipe_items').delete().eq('recipe_id', recipeId!)
    }

    const validItems = recipeItems.filter(i => i.raw_material_id && i.quantity)
    if (validItems.length > 0) {
      await supabase.from('recipe_items').insert(
        validItems.map(i => ({
          recipe_id: recipeId,
          raw_material_id: i.raw_material_id,
          quantity: i.quantity,
        }))
      )
    }

    // Calcula y actualiza el precio del producto principal:
    const finalCost = validItems.reduce((sum, item) => {
      const mat = materials.find(m => m.id === item.raw_material_id)
      if (!mat || !item.quantity) return sum
      return sum + item.quantity * mat.unit_price
    }, 0)
    
    const yieldQty = editingRecipe.yield_qty ?? 1
    const perUnit = yieldQty > 0 ? finalCost / yieldQty : finalCost
    const suggestedPrice = priceFromMarkup(perUnit, markupPct)

    const finalPrice = manualPrice ? roundUpTo100(typedManualPrice) : suggestedPrice

    // El nombre de la receta es el del producto asociado, por eso se actualizan juntos.
    // El precio manual se conserva aunque luego cambien ingredientes o margen.
    const { error: productUpdateError } = await supabase.from('products').update({
      name: typedProductName,
      price: finalPrice,
      unit: saleMode,
      manual_price: manualPrice,
    }).eq('id', productId)
    if (productUpdateError) {
      setRecipeError(`No se pudo actualizar el nombre: ${productUpdateError.message}`)
      setSavingRecipe(false)
      return
    }

    await fetchRecipes() // refresca también la lista de productos
    setSavingRecipe(false)
    closeRecipe()
  }

  const deleteRecipe = async (id: string) => {
    if (!confirm('¿Eliminar esta receta?')) return
    await supabase.from('recipes').delete().eq('id', id)
    await fetchRecipes()
  }

  // ── Current recipe cost for the form preview ──────────────────────────────────
  const formCostPreview = () => {
    const cost = recipeItems.reduce((sum, item) => {
      const mat = materials.find(m => m.id === item.raw_material_id)
      if (!mat || !item.quantity) return sum
      return sum + item.quantity * mat.unit_price
    }, 0)
    const perUnit = (editingRecipe?.yield_qty ?? 1) > 0 ? cost / (editingRecipe?.yield_qty ?? 1) : cost
    const suggested = priceFromMarkup(perUnit, editingRecipe?.markup_pct ?? 300)
    return { cost, perUnit, suggested }
  }

  // Calcula el margen necesario para llegar a un precio de venta deseado.
  const applyTargetPrice = () => {
    setTargetError('')
    const target = Number(targetPrice.replace(',', '.'))
    const { perUnit } = formCostPreview()
    if (!Number.isFinite(target) || target <= 0) { setTargetError('Ingresá el precio al que querés llegar.'); return }
    if (!(perUnit > 0)) { setTargetError('Primero cargá los ingredientes y el rinde para conocer el costo.'); return }
    const markup = markupForPrice(perUnit, target)
    if (markup === null || markup < 0) { setTargetError(`Ese precio es menor que el costo por unidad (${fmtARS(perUnit)}).`); return }
    if (markup >= 10000) { setTargetError('Ese precio necesita un margen mayor a 9999,99%.'); return }
    setEditingRecipe(prev => ({ ...prev!, markup_pct: markup }))
  }

  // ── Precios del mostrador desactualizados ─────────────────────────────────────
  // El precio de cada producto se guarda al guardar su receta. Si después cambia
  // el costo de una materia prima, el precio del mostrador queda viejo hasta que
  // se actualiza. Los precios manuales nunca se tocan.
  const outdatedPrices = recipes.flatMap((recipe) => {
    const product = products.find(p => p.id === recipe.product_id)
    if (!product || product.manual_price) return []
    const suggested = calcSuggestedPrice(recipe)
    if (suggested <= 0) return []
    const current = product.price === null ? null : Number(product.price)
    if (current !== null && roundUpTo100(current) === suggested) return []
    return [{ productId: product.id, name: product.name, current, suggested }]
  })

  const applyRecipePrices = async (targets: { productId: string; name: string; suggested: number }[]) => {
    if (targets.length === 0) return
    if (targets.length > 1 && !confirm(`¿Actualizar el precio de ${targets.length} productos al que indica su receta?`)) return
    setApplyingPrices(true)
    setPriceMessage('')
    const failed: string[] = []
    for (const target of targets) {
      const { error } = await supabase.from('products').update({ price: target.suggested }).eq('id', target.productId).eq('manual_price', false)
      if (error) failed.push(target.name)
    }
    await fetchRecipes()
    setApplyingPrices(false)
    setPriceMessage(failed.length
      ? `No se pudo actualizar: ${failed.join(', ')}.`
      : targets.length === 1 ? `${targets[0].name}: precio actualizado a ${fmtARS(targets[0].suggested)}.` : `${targets.length} precios actualizados.`)
  }

  const fmtARS = (n: number) =>
    new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 }).format(n)

  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-8">
        <h1 className="font-sans text-3xl font-bold text-charcoal">Calculadora de Costos</h1>
        <p className="font-body text-warm-gray mt-1">
          Gestioná materias primas, recetas y calculá precios de venta automáticamente.
        </p>
      </div>

      {/* Tab switcher */}
      <div className="flex gap-2 mb-8 bg-white rounded-xl border border-border p-1 w-fit shadow-sm">
        <button
          onClick={() => setTab('materials')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-body text-sm font-medium transition-all ${
            tab === 'materials' ? 'bg-burgundy text-cream shadow-sm' : 'text-warm-gray hover:text-charcoal'
          }`}
        >
          <Package size={16} /> Materias Primas
        </button>
        <button
          onClick={() => setTab('recipes')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-body text-sm font-medium transition-all ${
            tab === 'recipes' ? 'bg-burgundy text-cream shadow-sm' : 'text-warm-gray hover:text-charcoal'
          }`}
        >
          <Calculator size={16} /> Recetas y Precios
        </button>
      </div>

      {/* ── MATERIALS TAB ── */}
      {tab === 'materials' && (
        <>
          {!recLoading && outdatedPrices.length > 0 && (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <AlertTriangle size={18} className="text-amber-700 shrink-0" />
              <p className="flex-1 font-body text-sm text-amber-900">
                {outdatedPrices.length === 1 ? 'Hay 1 producto' : `Hay ${outdatedPrices.length} productos`} con el precio del mostrador distinto al que indica su receta (por ejemplo, porque cambió el costo de una materia prima).
              </p>
              <button onClick={() => setTab('recipes')} className="px-3 py-2 rounded-lg bg-amber-700 text-white font-body text-xs font-semibold hover:bg-amber-800 whitespace-nowrap">Revisar precios</button>
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between mb-4">
            <div className="relative flex-1 max-w-sm">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-warm-gray pointer-events-none" />
              <input
                type="text"
                value={matSearch}
                onChange={e => setMatSearch(e.target.value)}
                placeholder="Buscar materia prima o proveedor..."
                className="w-full pl-9 pr-3 py-2.5 border border-border rounded-xl font-body text-sm focus:outline-none focus:border-burgundy bg-white"
              />
            </div>
            <button
              onClick={openNewMat}
              className="flex items-center gap-2 px-4 py-2.5 bg-burgundy text-cream rounded-xl font-body text-sm font-semibold hover:bg-burgundy-dark transition-colors shadow-md whitespace-nowrap"
            >
              <Plus size={15} /> Nueva materia prima
            </button>
          </div>

          {/* Material form modal */}
          {editingMat && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md">
                <div className="flex items-center justify-between p-6 border-b border-border">
                  <h2 className="font-sans text-lg font-bold text-charcoal">
                    {isNewMat ? 'Nueva Materia Prima' : 'Editar Materia Prima'}
                  </h2>
                  <button onClick={closeMat} className="text-warm-gray hover:text-charcoal"><X size={20} /></button>
                </div>
                <div className="p-6 flex flex-col gap-4">
                  {[
                    { field: 'name', label: 'Nombre *', type: 'text', placeholder: 'Ej: Harina 000' },
                    { field: 'supplier', label: 'Proveedor', type: 'text', placeholder: 'Ej: Molinos Cañuelas' },
                    { field: 'unit_price', label: 'Precio por unidad (ARS)', type: 'number', placeholder: 'Ingresá el precio' },
                  ].map(({ field, label, type, placeholder }) => (
                    <div key={field} className="flex flex-col gap-1">
                      <label className="font-body text-xs text-warm-gray uppercase tracking-wide">{label}</label>
                      <input
                        type={type}
                        value={(editingMat[field as keyof RawMaterial] as string | number) ?? ''}
                        onChange={e => setEditingMat(prev => ({
                          ...prev!,
                          [field]: type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value,
                        }))}
                        placeholder={placeholder}
                        min={type === 'number' ? 0 : undefined}
                        step={type === 'number' ? 'any' : undefined}
                        className="px-3 py-2.5 border border-border rounded-lg font-body text-sm focus:outline-none focus:border-burgundy"
                      />
                    </div>
                  ))}
                  <div className="flex flex-col gap-1">
                    <label className="font-body text-xs text-warm-gray uppercase tracking-wide">Unidad de compra</label>
                    <select
                      value={editingMat.unit ?? 'kg'}
                      onChange={e => setEditingMat(prev => ({ ...prev!, unit: e.target.value }))}
                      className="px-3 py-2.5 border border-border rounded-lg font-body text-sm focus:outline-none focus:border-burgundy bg-white"
                    >
                      {UNITS.map(u => <option key={u}>{u}</option>)}
                    </select>
                  </div>
                  <div className="flex gap-3 pt-2">
                    <button onClick={saveMat}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-burgundy text-cream rounded-xl font-body text-sm font-semibold hover:bg-burgundy-dark transition-colors">
                      <Save size={15} /> Guardar
                    </button>
                    <button onClick={closeMat}
                      className="px-4 py-3 border border-border text-warm-gray rounded-xl font-body text-sm hover:text-charcoal transition-colors">
                      Cancelar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {matLoading ? (
            <div className="text-center py-12 text-warm-gray font-body">Cargando...</div>
          ) : (
            <div className="bg-white rounded-2xl border border-border shadow-sm overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="bg-cream-dark border-b border-border">
                    <th className="text-left px-4 py-3 font-body text-xs text-warm-gray uppercase tracking-wide">Ingrediente</th>
                    <th className="text-left px-4 py-3 font-body text-xs text-warm-gray uppercase tracking-wide hidden sm:table-cell">Proveedor</th>
                    <th className="text-left px-4 py-3 font-body text-xs text-warm-gray uppercase tracking-wide">Precio / Unidad</th>
                    <th className="text-right px-4 py-3 font-body text-xs text-warm-gray uppercase tracking-wide">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {materials
                    .filter(m => `${m.name} ${m.supplier ?? ''}`.toLowerCase().includes(matSearch.toLowerCase()))
                    .map((m) => (
                    <tr key={m.id} className="border-b border-border/50 hover:bg-cream/40 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-body text-sm font-semibold text-charcoal">{m.name}</div>
                        <div className="font-body text-xs text-warm-gray">{m.unit}</div>
                      </td>
                      <td className="px-4 py-3 hidden sm:table-cell font-body text-sm text-warm-gray">{m.supplier ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className="font-num text-sm font-bold text-burgundy">{fmtARS(m.unit_price)}</span>
                        <span className="font-body text-xs text-warm-gray ml-1">/ {m.unit}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => openEditMat(m)}
                            className="p-1.5 rounded-lg text-warm-gray hover:text-burgundy hover:bg-burgundy/10 transition-colors">
                            <Pencil size={15} />
                          </button>
                          <button onClick={() => deleteMat(m.id)}
                            className="p-1.5 rounded-lg text-warm-gray hover:text-red-500 hover:bg-red-50 transition-colors">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {materials.length === 0 && (
                <div className="text-center py-12 text-warm-gray font-body text-sm">No hay materias primas. Agregá la primera.</div>
              )}
              {materials.length > 0 && materials.filter(m => `${m.name} ${m.supplier ?? ''}`.toLowerCase().includes(matSearch.toLowerCase())).length === 0 && (
                <div className="text-center py-12 text-warm-gray font-body text-sm">Sin resultados para “{matSearch}”.</div>
              )}
            </div>
          )}
        </>
      )}

      {/* ── RECIPES TAB ── */}
      {tab === 'recipes' && (
        <>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between mb-4">
            <div className="relative flex-1 max-w-sm">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-warm-gray pointer-events-none" />
              <input
                type="text"
                value={recipeSearch}
                onChange={e => setRecipeSearch(e.target.value)}
                placeholder="Buscar producto o receta..."
                className="w-full pl-9 pr-3 py-2.5 border border-border rounded-xl font-body text-sm focus:outline-none focus:border-burgundy bg-white"
              />
            </div>
            <button
              onClick={openNewRecipe}
              className="flex items-center gap-2 px-4 py-2.5 bg-burgundy text-cream rounded-xl font-body text-sm font-semibold hover:bg-burgundy-dark transition-colors shadow-md whitespace-nowrap"
            >
              <Plus size={15} /> Nueva receta
            </button>
          </div>

          {!recLoading && outdatedPrices.length > 0 && (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
              <AlertTriangle size={18} className="text-amber-700 shrink-0" />
              <p className="flex-1 font-body text-sm text-amber-900">
                {outdatedPrices.length === 1 ? '1 producto tiene' : `${outdatedPrices.length} productos tienen`} en el mostrador un precio distinto al de su receta. Están marcados abajo; podés actualizarlos de a uno o todos juntos. Los precios manuales no se tocan.
              </p>
              <button onClick={() => void applyRecipePrices(outdatedPrices)} disabled={applyingPrices}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-amber-700 text-white font-body text-xs font-semibold hover:bg-amber-800 disabled:opacity-50 whitespace-nowrap">
                <RefreshCw size={13} className={applyingPrices ? 'animate-spin' : ''} /> Actualizar {outdatedPrices.length === 1 ? 'precio' : `los ${outdatedPrices.length} precios`}
              </button>
            </div>
          )}
          {priceMessage && <div className="mb-4 px-4 py-3 rounded-xl bg-green-50 border border-green-200 text-green-800 font-body text-sm">{priceMessage}</div>}

          {/* Recipe form modal */}
          {editingRecipe && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between p-6 border-b border-border sticky top-0 bg-white z-10">
                  <h2 className="font-sans text-lg font-bold text-charcoal">
                    {isNewRecipe ? 'Nueva Receta' : 'Editar Receta'}
                  </h2>
                  <button onClick={closeRecipe} className="text-warm-gray hover:text-charcoal"><X size={20} /></button>
                </div>
                <div className="p-6 flex flex-col gap-5">
                  {/* El nombre de la receta y el producto asociado se mantienen sincronizados. */}
                  <div className="flex flex-col gap-1">
                    <label className="font-body text-xs text-warm-gray uppercase tracking-wide">Nombre de la receta *</label>
                    <input
                      list="rec-products"
                      value={productName}
                      onChange={e => {
                        const val = e.target.value
                        setProductName(val)
                        if (isNewRecipe) {
                          const match = products.find(p => p.name.toLowerCase() === val.trim().toLowerCase())
                          setEditingRecipe(prev => ({ ...prev!, product_id: match ? match.id : '' }))
                          if (match) {
                            setSaleMode(match.unit === 'kg' ? 'kg' : 'unidad')
                            setManualPrice(match.manual_price ?? false)
                            setManualPriceValue(match.price === null ? '' : String(match.price))
                          } else {
                            setManualPrice(false)
                            setManualPriceValue('')
                          }
                        }
                      }}
                      placeholder="Escribí el nombre de la receta"
                      className="px-3 py-2.5 border border-border rounded-lg font-body text-sm focus:outline-none focus:border-burgundy bg-white"
                    />
                    <datalist id="rec-products">
                      {products.map(p => <option key={p.id} value={p.name} />)}
                    </datalist>
                    {isNewRecipe && productName.trim() && !products.some(p => p.name.toLowerCase() === productName.trim().toLowerCase()) && (
                      <span className="font-body text-xs text-burgundy">Se creará el producto “{productName.trim()}”.</span>
                    )}
                    <span className="font-body text-xs text-warm-gray">{isNewRecipe ? 'Toda receta pertenece a un producto. Un producto sí puede existir sin receta.' : 'Al cambiar este nombre también se actualizará el producto en los mostradores, stock y listas.'}</span>
                  </div>

                  {/* Modalidad de venta */}
                  <div className="flex flex-col gap-1">
                    <label className="font-body text-xs text-warm-gray uppercase tracking-wide">Unidad de la receta y de venta</label>
                    <select
                      value={saleMode}
                      onChange={e => setSaleMode(e.target.value as 'kg' | 'unidad')}
                      className="px-3 py-2.5 border border-border rounded-lg font-body text-sm focus:outline-none focus:border-burgundy bg-white"
                    >
                      <option value="kg">Kilos (kg)</option>
                      <option value="unidad">Unidades</option>
                    </select>
                  </div>

                  {/* Rinde + margen */}
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <label className="font-body text-xs text-warm-gray uppercase tracking-wide">
                        {saleMode === 'kg' ? 'Rinde (kg)' : 'Rinde (unidades)'}
                      </label>
                      <input type="number" min="0.001" step="any"
                        value={editingRecipe.yield_qty ?? ''}
                        placeholder="Cantidad"
                        onChange={e => setEditingRecipe(prev => ({ ...prev!, yield_qty: e.target.value === '' ? undefined : Number(e.target.value) }))}
                        className="px-3 py-2.5 border border-border rounded-lg font-body text-sm focus:outline-none focus:border-burgundy" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="font-body text-xs text-warm-gray uppercase tracking-wide">Margen (%)</label>
                      <input type="number" min="0" max="9999.99" step="0.01"
                        value={editingRecipe.markup_pct ?? ''}
                        placeholder="300"
                        onChange={e => setEditingRecipe(prev => ({ ...prev!, markup_pct: e.target.value === '' ? undefined : Number(e.target.value) }))}
                        className="px-3 py-2.5 border border-border rounded-lg font-body text-sm focus:outline-none focus:border-burgundy" />
                      <span className="font-body text-[11px] text-warm-gray">Acepta decimales, por ejemplo 265,7.</span>
                    </div>
                  </div>

                  {!manualPrice && (
                    <div className="rounded-xl border border-border p-4 flex flex-col gap-2">
                      <label className="font-body text-xs text-warm-gray uppercase tracking-wide flex items-center gap-1.5"><Target size={13} /> ¿A qué precio querés llegar? (opcional)</label>
                      <div className="flex gap-2">
                        <input type="number" min="0" step="1" value={targetPrice}
                          onChange={(event) => { setTargetPrice(event.target.value); setTargetError('') }}
                          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applyTargetPrice() } }}
                          placeholder="Ej.: 1400" className="flex-1 px-3 py-2 border border-border rounded-lg font-num text-sm focus:outline-none focus:border-burgundy" />
                        <button type="button" onClick={applyTargetPrice}
                          className="px-3 py-2 rounded-lg border border-burgundy text-burgundy font-body text-xs font-semibold hover:bg-burgundy hover:text-cream transition-colors whitespace-nowrap">
                          Calcular margen
                        </button>
                      </div>
                      <span className="font-body text-[11px] text-warm-gray">Calcula el margen, con decimales, para llegar a ese precio (redondeado hacia arriba a $100). El precio queda atado al costo: si suben los ingredientes, sube manteniendo el margen.</span>
                      {targetError && <span className="font-body text-xs text-red-600">{targetError}</span>}
                    </div>
                  )}

                  <div className="rounded-xl border border-border bg-cream/30 p-4 flex flex-col gap-3">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input type="checkbox" checked={manualPrice} onChange={(event) => setManualPrice(event.target.checked)} className="w-4 h-4 mt-0.5 accent-burgundy" />
                      <span>
                        <span className="block font-body text-sm font-semibold text-charcoal">Usar precio manual e ignorar la receta</span>
                        <span className="block font-body text-xs text-warm-gray">El costo y el sugerido siguen visibles como referencia.</span>
                      </span>
                    </label>
                    {manualPrice && (
                      <div className="flex flex-col gap-1">
                        <label className="font-body text-xs text-warm-gray uppercase tracking-wide">Precio de venta</label>
                        <input type="number" min="0" step="1" value={manualPriceValue} onChange={(event) => setManualPriceValue(event.target.value)}
                          placeholder="0" className="px-3 py-2.5 border border-border rounded-lg font-num text-sm focus:outline-none focus:border-burgundy bg-white" />
                        <span className="font-body text-[11px] text-warm-gray">Al guardar se redondea hacia arriba al próximo múltiplo de $100.</span>
                      </div>
                    )}
                  </div>

                  {/* Ingredients */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <label className="font-body text-xs text-warm-gray uppercase tracking-wide">Ingredientes</label>
                      <button onClick={addRecipeItem}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs font-body font-semibold text-burgundy bg-burgundy/10 hover:bg-burgundy hover:text-cream rounded-lg transition-colors">
                        <Plus size={13} /> Agregar
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {recipeItems.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <select
                            value={item.raw_material_id ?? ''}
                            onChange={e => updateRecipeItem(idx, 'raw_material_id', e.target.value)}
                            className="flex-1 px-3 py-2 border border-border rounded-lg font-body text-sm focus:outline-none focus:border-burgundy bg-white"
                          >
                            <option value="">— Seleccionar —</option>
                            {materials.map(m => (
                              <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>
                            ))}
                          </select>
                          <input
                            type="number" min="0" step="any"
                            value={item.quantity ?? ''}
                            onChange={e => updateRecipeItem(idx, 'quantity', e.target.value === '' ? undefined : Number(e.target.value))}
                            placeholder="Cant."
                            className="w-24 px-3 py-2 border border-border rounded-lg font-body text-sm focus:outline-none focus:border-burgundy"
                          />
                          <button onClick={() => removeRecipeItem(idx)}
                            className="p-2 text-warm-gray hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                            <X size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Live cost preview */}
                  {(() => {
                    const { cost, perUnit, suggested } = formCostPreview()
                    return (
                      <div className="bg-cream-dark rounded-xl p-4 grid grid-cols-3 gap-4 text-center">
                        <div>
                          <div className="font-body text-xs text-warm-gray uppercase tracking-wide mb-1">Costo total receta</div>
                          <div className="font-num text-lg font-bold text-charcoal">{fmtARS(cost)}</div>
                        </div>
                        <div>
                          <div className="font-body text-xs text-warm-gray uppercase tracking-wide mb-1">Costo por unidad</div>
                          <div className="font-num text-lg font-bold text-charcoal">{fmtARS(perUnit)}</div>
                        </div>
                        <div>
                          <div className="font-body text-xs text-warm-gray uppercase tracking-wide mb-1">Precio sugerido / {saleMode === 'kg' ? 'kg' : 'unidad'}</div>
                          <div className="font-num text-lg font-bold text-burgundy">{fmtARS(suggested)}</div>
                        </div>
                      </div>
                    )
                  })()}

                  <div className="flex flex-col gap-1">
                    <label className="font-body text-xs text-warm-gray uppercase tracking-wide">Notas</label>
                    <textarea
                      value={editingRecipe.notes ?? ''}
                      onChange={e => setEditingRecipe(prev => ({ ...prev!, notes: e.target.value }))}
                      rows={2}
                      placeholder="Observaciones opcionales..."
                      className="px-3 py-2.5 border border-border rounded-lg font-body text-sm focus:outline-none focus:border-burgundy resize-none"
                    />
                  </div>

                  {recipeError && <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-body text-sm">{recipeError}</div>}
                  <div className="flex gap-3 pt-2">
                    <button onClick={saveRecipe} disabled={savingRecipe}
                      className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-burgundy text-cream rounded-xl font-body text-sm font-semibold hover:bg-burgundy-dark transition-colors disabled:opacity-50">
                      <Save size={15} /> {savingRecipe ? 'Guardando...' : 'Guardar Receta'}
                    </button>
                    <button onClick={closeRecipe}
                      className="px-4 py-3 border border-border text-warm-gray rounded-xl font-body text-sm hover:text-charcoal transition-colors">
                      Cancelar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {recLoading ? (
            <div className="text-center py-12 text-warm-gray font-body">Cargando...</div>
          ) : (
            <div className="flex flex-col gap-4">
              {recipes
                .filter((recipe) => {
                  const p = products.find(pp => pp.id === recipe.product_id)
                  return (p?.name ?? '').toLowerCase().includes(recipeSearch.toLowerCase())
                })
                .map((recipe) => {
                const product = products.find(p => p.id === recipe.product_id)
                const costTotal = calcRecipeCost(recipe)
                const costPerUnit = recipe.yield_qty > 0 ? costTotal / recipe.yield_qty : costTotal
                const suggested = calcSuggestedPrice(recipe)
                const expanded = expandedRecipe === recipe.id
                const outdated = outdatedPrices.find(item => item.productId === recipe.product_id)

                return (
                  <div key={recipe.id} className="bg-white rounded-2xl border border-border shadow-sm overflow-hidden">
                    <div
                      className="flex items-center justify-between p-5 cursor-pointer hover:bg-cream/50 transition-colors"
                      onClick={() => setExpandedRecipe(expanded ? null : recipe.id)}
                    >
                      <div className="flex items-center gap-3">
                        {expanded ? <ChevronDown size={18} className="text-warm-gray" /> : <ChevronRight size={18} className="text-warm-gray" />}
                        <div>
                          <div className="font-body font-semibold text-charcoal">{product?.name ?? 'Producto eliminado'}</div>
                          <div className="font-body text-xs text-warm-gray mt-0.5">
                            Rinde {recipe.yield_qty} {product?.unit ?? 'und'} · Margen {Number(recipe.markup_pct).toLocaleString('es-AR')}%
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-6">
                        <div className="text-right hidden sm:block">
                          <div className="font-body text-xs text-warm-gray">Costo/unidad</div>
                          <div className="font-num text-sm font-semibold text-charcoal">{fmtARS(costPerUnit)}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-body text-xs text-warm-gray flex items-center gap-1 justify-end"><TrendingUp size={11} /> Precio sugerido</div>
                          <div className="font-num text-base font-bold text-burgundy">{fmtARS(suggested)}</div>
                          {product?.manual_price && product.price !== null && (
                            <div className="font-body text-[11px] text-warm-gray">Manual: {fmtARS(roundUpTo100(Number(product.price)))}</div>
                          )}
                          {outdated && (
                            <button
                              onClick={(e) => { e.stopPropagation(); void applyRecipePrices([outdated]) }}
                              disabled={applyingPrices}
                              title="Actualizar el precio del mostrador al que indica la receta"
                              className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-body text-[11px] font-semibold hover:bg-amber-200 disabled:opacity-50"
                            >
                              <AlertTriangle size={11} /> Mostrador: {outdated.current === null ? 'sin precio' : fmtARS(roundUpTo100(outdated.current))} · Aplicar
                            </button>
                          )}
                        </div>
                        <div className="flex gap-1">
                          <button
                            onClick={(e) => { e.stopPropagation(); openEditRecipe(recipe) }}
                            className="p-1.5 rounded-lg text-warm-gray hover:text-burgundy hover:bg-burgundy/10 transition-colors"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); deleteRecipe(recipe.id) }}
                            className="p-1.5 rounded-lg text-warm-gray hover:text-red-500 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </div>

                    {expanded && (
                      <div className="border-t border-border px-5 pb-5 pt-4">
                        <table className="w-full">
                          <thead>
                            <tr className="text-left">
                              <th className="font-body text-xs text-warm-gray uppercase tracking-wide pb-2">Ingrediente</th>
                              <th className="font-body text-xs text-warm-gray uppercase tracking-wide pb-2">Cantidad</th>
                              <th className="font-body text-xs text-warm-gray uppercase tracking-wide pb-2">Precio unit.</th>
                              <th className="font-body text-xs text-warm-gray uppercase tracking-wide pb-2 text-right">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {recipe.items.map(item => (
                              <tr key={item.id} className="border-t border-border/40">
                                <td className="py-2 font-body text-sm text-charcoal">{item.raw_material?.name ?? '—'}</td>
                                <td className="py-2 font-body text-sm text-warm-gray">{item.quantity} {item.raw_material?.unit}</td>
                                <td className="py-2 font-body text-sm text-warm-gray">{item.raw_material ? fmtARS(item.raw_material.unit_price) : '—'}</td>
                                <td className="py-2 font-body text-sm font-semibold text-charcoal text-right">
                                  {item.raw_material ? fmtARS(item.quantity * item.raw_material.unit_price) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="border-t-2 border-border">
                              <td colSpan={3} className="pt-2 font-body text-sm font-semibold text-charcoal">Total receta</td>
                              <td className="pt-2 font-num text-sm font-bold text-charcoal text-right">{fmtARS(costTotal)}</td>
                            </tr>
                            <tr>
                              <td colSpan={3} className="py-1 font-body text-sm text-warm-gray">Costo por unidad producida</td>
                              <td className="py-1 font-num text-sm font-semibold text-warm-gray text-right">{fmtARS(costPerUnit)}</td>
                            </tr>
                            <tr>
                              <td colSpan={3} className="py-1 font-body text-sm font-semibold text-burgundy">
                                Precio de venta sugerido (+{Number(recipe.markup_pct).toLocaleString('es-AR')}%)
                              </td>
                              <td className="py-1 font-num text-base font-bold text-burgundy text-right">{fmtARS(suggested)}</td>
                            </tr>
                          </tfoot>
                        </table>
                        {recipe.notes && (
                          <p className="mt-3 font-body text-xs text-warm-gray italic border-t border-border pt-3">{recipe.notes}</p>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
              {recipes.length === 0 && (
                <div className="text-center py-16 bg-white rounded-2xl border border-border font-body text-warm-gray text-sm">
                  No hay recetas. Creá la primera.
                </div>
              )}
              {recipes.length > 0 && recipes.filter((recipe) => {
                const p = products.find(pp => pp.id === recipe.product_id)
                return (p?.name ?? '').toLowerCase().includes(recipeSearch.toLowerCase())
              }).length === 0 && (
                <div className="text-center py-16 bg-white rounded-2xl border border-border font-body text-warm-gray text-sm">
                  Sin resultados para “{recipeSearch}”.
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
