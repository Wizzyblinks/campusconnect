use std::{cell::RefCell, fmt::Debug};

use js_sys::Array;
use mls_rs::{
    client_builder::{BaseConfig, WithCryptoProvider, WithIdentityProvider},
    group::{Group, ReceivedMessage},
    identity::{
        basic::{BasicCredential, BasicIdentityProvider},
        SigningIdentity,
    },
    CipherSuite, Client, CryptoProvider, MlsMessage,
};
use mls_rs_crypto_webcrypto::WebCryptoProvider;
use wasm_bindgen::prelude::*;

type ClientConfig = WithIdentityProvider<
    BasicIdentityProvider,
    WithCryptoProvider<WebCryptoProvider, BaseConfig>,
>;
type MlsClient = Client<ClientConfig>;
type MlsGroup = Group<ClientConfig>;

const CIPHER_SUITE: CipherSuite = CipherSuite::P256_AES128;

struct ClientState {
    client: MlsClient,
    group: Option<MlsGroup>,
    public_key: Vec<u8>,
}

thread_local! {
    static CLIENT_STATE: RefCell<Option<ClientState>> = const { RefCell::new(None) };
}

fn js_error(error: impl Debug) -> JsValue {
    JsValue::from_str(&format!("{error:?}"))
}

fn take_state() -> Result<ClientState, JsValue> {
    CLIENT_STATE.with(|state| {
        state
            .borrow_mut()
            .take()
            .ok_or_else(|| JsValue::from_str("Initialize this client first"))
    })
}

fn store_state(state: ClientState) {
    CLIENT_STATE.with(|slot| *slot.borrow_mut() = Some(state));
}

fn wire_bytes(message: &MlsMessage) -> Result<Vec<u8>, JsValue> {
    message.to_bytes().map_err(js_error)
}

#[wasm_bindgen]
pub async fn initialize(identity: String) -> Result<(), JsValue> {
    let crypto = WebCryptoProvider::default();
    let suite = crypto
        .cipher_suite_provider(CIPHER_SUITE)
        .ok_or_else(|| JsValue::from_str("The browser crypto provider does not support this suite"))?;
    let (secret_key, public_key) = suite.signature_key_generate().await.map_err(js_error)?;
    let public_key_bytes = public_key.as_bytes().to_vec();
    let credential = BasicCredential::new(identity.into_bytes());
    let signing_identity = SigningIdentity::new(credential.into_credential(), public_key);
    let client = Client::builder()
        .identity_provider(BasicIdentityProvider)
        .crypto_provider(crypto)
        .signing_identity(signing_identity, secret_key, CIPHER_SUITE)
        .build();

    store_state(ClientState {
        client,
        group: None,
        public_key: public_key_bytes,
    });
    Ok(())
}

#[wasm_bindgen]
pub fn public_identity_key() -> Result<Vec<u8>, JsValue> {
    let public_key = CLIENT_STATE.with(|state| {
        state
            .borrow()
            .as_ref()
            .map(|state| state.public_key.clone())
    });
    public_key.ok_or_else(|| JsValue::from_str("Initialize this client first"))
}

#[wasm_bindgen]
pub fn current_epoch() -> Result<u64, JsValue> {
    CLIENT_STATE.with(|state| {
        let state = state.borrow();
        let group = state
            .as_ref()
            .and_then(|state| state.group.as_ref())
            .ok_or_else(|| JsValue::from_str("Join or create a group first"))?;
        Ok(group.context().epoch())
    })
}

#[wasm_bindgen]
pub async fn create_group() -> Result<Vec<u8>, JsValue> {
    let mut state = take_state()?;
    let result = async {
        let group = state
            .client
            .group_builder()
            .map_err(js_error)?
            .build()
            .await
            .map_err(js_error)?;
        let group_id = group.group_id().to_vec();
        state.group = Some(group);
        Ok(group_id)
    }
    .await;
    store_state(state);
    result
}

#[wasm_bindgen]
pub async fn generate_key_package() -> Result<Vec<u8>, JsValue> {
    let state = take_state()?;
    let result = state
        .client
        .generate_key_package_message(Default::default(), Default::default(), None)
        .await
        .map_err(js_error)
        .and_then(|message| wire_bytes(&message));
    store_state(state);
    result
}

#[wasm_bindgen]
pub async fn add_member(key_package: Vec<u8>) -> Result<Array, JsValue> {
    let mut state = take_state()?;
    let result = async {
        let package = MlsMessage::from_bytes(&key_package).map_err(js_error)?;
        let group = state
            .group
            .as_mut()
            .ok_or_else(|| JsValue::from_str("Create a group before adding members"))?;
        let output = group
            .commit_builder()
            .await
            .map_err(js_error)?
            .add_member(package)
            .await
            .map_err(js_error)?
            .build()
            .await
            .map_err(js_error)?;
        group.apply_pending_commit().await.map_err(js_error)?;

        let welcome = output
            .welcome_messages
            .first()
            .ok_or_else(|| JsValue::from_str("MLS add operation produced no Welcome message"))?;
        let result = Array::new();
        result.push(&js_sys::Uint8Array::from(wire_bytes(&output.commit_message)?.as_slice()));
        result.push(&js_sys::Uint8Array::from(wire_bytes(welcome)?.as_slice()));
        Ok(result)
    }
    .await;
    store_state(state);
    result
}

#[wasm_bindgen]
pub async fn join_group(welcome: Vec<u8>) -> Result<(), JsValue> {
    let mut state = take_state()?;
    let result = async {
        let welcome = MlsMessage::from_bytes(&welcome).map_err(js_error)?;
        let (group, _) = state
            .client
            .join_group(None, &welcome, None)
            .await
            .map_err(js_error)?;
        state.group = Some(group);
        Ok(())
    }
    .await;
    store_state(state);
    result
}

#[wasm_bindgen]
pub async fn encrypt_message(plaintext: String) -> Result<Vec<u8>, JsValue> {
    let mut state = take_state()?;
    let result = async {
        let group = state
            .group
            .as_mut()
            .ok_or_else(|| JsValue::from_str("Join or create a group first"))?;
        let message = group
            .encrypt_application_message(plaintext.as_bytes(), Default::default())
            .await
            .map_err(js_error)?;
        wire_bytes(&message)
    }
    .await;
    store_state(state);
    result
}

#[wasm_bindgen]
pub async fn decrypt_message(message: Vec<u8>) -> Result<String, JsValue> {
    let mut state = take_state()?;
    let result = async {
        let message = MlsMessage::from_bytes(&message).map_err(js_error)?;
        let group = state
            .group
            .as_mut()
            .ok_or_else(|| JsValue::from_str("Join or create a group first"))?;
        match group
            .process_incoming_message(message)
            .await
            .map_err(js_error)?
        {
            ReceivedMessage::ApplicationMessage(description) => {
                String::from_utf8(description.data().to_vec()).map_err(js_error)
            }
            _ => Err(JsValue::from_str("Expected an MLS application message")),
        }
    }
    .await;
    store_state(state);
    result
}

#[wasm_bindgen]
pub async fn process_commit(message: Vec<u8>) -> Result<u64, JsValue> {
    let mut state = take_state()?;
    let result = async {
        let message = MlsMessage::from_bytes(&message).map_err(js_error)?;
        let group = state
            .group
            .as_mut()
            .ok_or_else(|| JsValue::from_str("Join or create a group first"))?;
        match group
            .process_incoming_message(message)
            .await
            .map_err(js_error)?
        {
            ReceivedMessage::Commit(_) => Ok(group.context().epoch()),
            _ => Err(JsValue::from_str("Expected an MLS commit message")),
        }
    }
    .await;
    store_state(state);
    result
}

#[wasm_bindgen]
pub async fn refresh_epoch() -> Result<Vec<u8>, JsValue> {
    let mut state = take_state()?;
    let result = async {
        let group = state
            .group
            .as_mut()
            .ok_or_else(|| JsValue::from_str("Create or join a group first"))?;
        let output = group.commit(Vec::new()).await.map_err(js_error)?;
        group.apply_pending_commit().await.map_err(js_error)?;
        wire_bytes(&output.commit_message)
    }
    .await;
    store_state(state);
    result
}

#[wasm_bindgen]
pub async fn remove_second_member() -> Result<Vec<u8>, JsValue> {
    let mut state = take_state()?;
    let result = async {
        let group = state
            .group
            .as_mut()
            .ok_or_else(|| JsValue::from_str("Create a group before removing members"))?;
        let output = group
            .commit_builder()
            .await
            .map_err(js_error)?
            .remove_member(1)
            .await
            .map_err(js_error)?
            .build()
            .await
            .map_err(js_error)?;
        group.apply_pending_commit().await.map_err(js_error)?;
        wire_bytes(&output.commit_message)
    }
    .await;
    store_state(state);
    result
}

#[wasm_bindgen]
pub fn clear_client() {
    CLIENT_STATE.with(|state| *state.borrow_mut() = None);
}
