use cardano/address.{Address, VerificationKey, Script}
use cardano/transaction.{OutputReference, Transaction}
use cardano/assets
use aiken/collection/list
use aiken/interval.{Finite, IntervalBound}

pub type ContractMetadata {
    contract_identifier: ByteArray,
    lease_start: Int,
    lease_end: Option<Int>
}

pub type DepositDatum {
    tenant: Address,
    landlord: Address,
    arbiter: Option<Address>,
    amount: Int,
    contract_info: ContractMetadata
}

pub type Action {
    ReleaseToTenant
    PayoutToLandlord { claim: Int }
}

pub type Redeemer {
    action: Action
}

validator rent_deposit {
  spend(
    datum_opt: Option<DepositDatum>,
    redeemer: Redeemer,
    _own_ref: OutputReference,
    tx: Transaction
  ) {
    expect Some(d) = datum_opt
    
    when redeemer.action is {
      ReleaseToTenant ->
        handle_release_to_tenant(d, tx)
      
      PayoutToLandlord { claim } ->
        handle_payout_to_landlord(d, claim, tx)
    }
  }
  
  else(_) {
    fail
  }
}

// Check if transaction is signed by an address
fn signed_by(tx: Transaction, addr: Address) -> Bool {
  when addr.payment_credential is {
    VerificationKey(hash) ->
      list.has(tx.extra_signatories, hash)
    Script(_) -> False
  }
}

// Check if at least `min` lovelace is paid to an address
fn paid_to_at_least(tx: Transaction, addr: Address, min: Int) -> Bool {
  let outputs_to_addr = 
    tx.outputs
      |> list.filter(fn(output) { output.address == addr })
  
  let total_paid = 
    outputs_to_addr
      |> list.foldl(0, fn(output, acc) { 
          acc + assets.lovelace_of(output.value)
         })
  
  total_paid >= min
}

// Check if transaction validity range is after lease end
fn after_lease_end(tx: Transaction, lease_end: Int) -> Bool {
  when tx.validity_range.lower_bound.bound_type is {
    Finite(start) -> start >= lease_end
    _ -> False
  }
}

fn handle_release_to_tenant(d: DepositDatum, tx: Transaction) -> Bool {
  // Mutual consent: both parties must sign
  let both_signed = 
    signed_by(tx, d.tenant) && 
    signed_by(tx, d.landlord)
  
  let tenant_paid = paid_to_at_least(tx, d.tenant, d.amount)
  
  and {
    both_signed,
    tenant_paid,
  }
}

fn handle_payout_to_landlord(
  d: DepositDatum, 
  claim: Int, 
  tx: Transaction
) -> Bool {
  // Validate claim amount
  let valid_claim = claim > 0 && claim <= d.amount
  
  let refund = d.amount - claim
  
  // Authorization: mutual consent OR arbiter
  let authorized = {
    let mutual = signed_by(tx, d.tenant) && signed_by(tx, d.landlord)
    let arbiter_approved = when d.arbiter is {
      Some(arb) -> signed_by(tx, arb)
      None -> False
    }
    mutual || arbiter_approved
  }
  
  // Check payouts
  let landlord_paid = paid_to_at_least(tx, d.landlord, claim)
  
  let tenant_refunded = if refund > 0 {
    paid_to_at_least(tx, d.tenant, refund)
  } else {
    True
  }
  
  and {
    valid_claim,
    authorized,
    landlord_paid,
    tenant_refunded,
  }
}
