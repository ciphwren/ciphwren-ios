// SPDX-FileCopyrightText: © 2019 EteSync Authors
// SPDX-License-Identifier: GPL-3.0-only

import * as React from "react";
import { useSelector, useDispatch } from "react-redux";
import { View, Linking, Clipboard } from "react-native";
import { Button, Text, Paragraph, HelperText } from "react-native-paper";
import { List } from "immutable";

import { Updates } from "expo";

import * as Etebase from "etebase";

import { StoreState, persistor, store } from "./store";

import { Title } from "./widgets/Typography";
import ScrollView from "./widgets/ScrollView";
import { logger, LogLevel, getLogs } from "./logging";
import Container from "./widgets/Container";
import { expo } from "../app.json";
import * as C from "./constants";
import { setSettings, addError, popError, clearErros, loginEb } from "./store/actions";
import { ChangesRefusedError } from "./sync/SyncManager";
import LogoutDialog from "./LogoutDialog";
import ConfirmationDialog from "./widgets/ConfirmationDialog";
import PasswordInput from "./widgets/PasswordInput";
import { useCredentials } from "./credentials";

// Opens a new issue about the crash, with what went wrong filled in (it's only sent once it's
// submitted there). Without the logs, as issues are public: they can be added by hand.
function reportCrash(error: Error) {
  const title = encodeURIComponent(`Crash: ${error.message}`.slice(0, 200));
  const body = encodeURIComponent([
    `Version: ${expo.version}`,
    "",
    "What happened before the crash:",
    "",
    "",
    "Error:",
    "```",
    `${error.message}\n${error.stack?.toString() ?? ""}`.slice(0, 4000),
    "```",
  ].join("\n"));
  Linking.openURL(`${C.reportIssue}/new?title=${title}&body=${body}`);
}

function SessionExpiredDialog() {
  const etebase = useCredentials()!;
  const dispatch = useDispatch();
  const [fetchFailed, setFetchFailed] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [errorPassword, setErrorPassword] = React.useState<string>();

  React.useEffect(() => {
    const fetch = async () => {
      try {
        await etebase.fetchToken();

        dispatch(loginEb(etebase));
        dispatch(popError());
      } catch (e) {
        if (e instanceof Etebase.UnauthorizedError) {
          setFetchFailed(true);
        } else {
          dispatch(addError(e));
        }
      }
    };

    fetch();
  }, []);

  return fetchFailed ? (
    <ConfirmationDialog
      title="Session expired"
      visible
      onOk={async () => {
        if (!password) {
          setErrorPassword("Password is required");
          return;
        }

        try {
          const { user, serverUrl } = etebase;
          const newEtebase = await Etebase.Account.login(user.username, password, serverUrl);

          dispatch(loginEb(newEtebase));
          dispatch(popError());
        } catch (e) {
          setErrorPassword(e.message);
        }
      }}
      onCancel={() => {
        dispatch(popError());
      }}
    >
      <>
        <Paragraph>
          Your login session has expired, please entry your login password:
        </Paragraph>
        <PasswordInput
          error={!!errorPassword}
          label="Password"
          accessibilityLabel="Password"
          value={password}
          onChangeText={setPassword}
        />
        <HelperText
          type="error"
          visible={!!errorPassword}
        >
          {errorPassword}
        </HelperText>
      </>
    </ConfirmationDialog>
  ) : null;
}

function ErrorBoundaryInner(props: React.PropsWithChildren<{ error: Error | undefined }>) {
  const etesync = useCredentials();
  const [showLogout, setShowLogout] = React.useState(false);
  const stateErrors: List<Error> = useSelector((state: StoreState) => state.errors);
  const [logs, setLogs] = React.useState<string>();

  const errors = props.error ? stateErrors.concat(props.error) : stateErrors;
  const fatalErrors = errors.filterNot((error) => error instanceof Etebase.PermissionDeniedError || error instanceof Etebase.HttpError || error instanceof Etebase.UnauthorizedError || error instanceof ChangesRefusedError);

  React.useEffect(() => {
    getLogs().then((value) => setLogs(value.join("\n")));
  }, []);

  const buttonStyle = { marginVertical: 5 };
  if (fatalErrors.count() > 0) {
    const error = fatalErrors.last<Error>();
    logger.critical(error.toString());
    const content = `${error.message}\n${error.stack}\n${logs}`;
    return (
      <ScrollView>
        <Container>
          <Title>Something went wrong!</Title>
          <View style={{ marginVertical: 15, flexDirection: "row", justifyContent: "space-evenly", flexWrap: "wrap" }}>
            <Button mode="contained" style={buttonStyle} onPress={() => reportCrash(error)}>Report Bug</Button>
            <Button mode="contained" style={buttonStyle} onPress={() => Clipboard.setString(content)}>Copy Text</Button>
            <Button mode="contained" style={buttonStyle} onPress={() => Updates.reloadFromCache()}>Reload App</Button>
            <Button mode="contained" style={buttonStyle} onPress={async () => {
              store.dispatch(setSettings({ logLevel: LogLevel.Debug }));
              persistor.persist();
              Updates.reloadFromCache();
            }}>Enable Logging &amp; Reload</Button>
            <Button disabled={!etesync} mode="contained" style={buttonStyle} onPress={() => setShowLogout(true)}>Logout &amp; Reload</Button>
          </View>
          <Text selectable>{content}</Text>
        </Container>
        <LogoutDialog visible={showLogout} onDismiss={(loggedOut) => {
          if (loggedOut) {
            Updates.reloadFromCache();
          }
          setShowLogout(false);
        }}
        />
      </ScrollView>
    );
  }

  let nonFatalErrorDialog;
  if (errors.count() > 0) {
    const error = errors.last<Error>();
    if (error instanceof Etebase.UnauthorizedError) {
      nonFatalErrorDialog = (
        <SessionExpiredDialog />
      );
    } else {
      const more = errors.count() > 1;
      nonFatalErrorDialog = (
        <ConfirmationDialog
          title={(error instanceof ChangesRefusedError) ? "Changes can't be uploaded" : (more) ? `Error (${errors.count()} remaining)` : "Error"}
          visible={!!error}
          onOk={() => {
            store.dispatch(popError());
          }}
          labelCancel="Dismiss all"
          onCancel={(more) ? () => {
            store.dispatch(clearErros());
          } : undefined}
        >
          {(error instanceof ChangesRefusedError) ? (
            <>
              <Paragraph>
                The server doesn't accept changes from this account at the moment ({error.message}). This happens, for example, when the account's subscription has ended.
              </Paragraph>
              <Paragraph>
                Your contacts, calendars and reminders on this device are still synced from the server. Changes made on this device stay here, and are uploaded once the server accepts them again.
              </Paragraph>
            </>
          ) : (
            <Paragraph>
              {error.toString()}
            </Paragraph>
          )}
        </ConfirmationDialog>
      );
    }
  }

  return <>
    {props.children}

    {nonFatalErrorDialog}
  </>;
}

interface PropsType {
  children: React.ReactNode | React.ReactNode[];
}

class ErrorBoundary extends React.Component<PropsType> {
  public state: {
    error?: Error;
  };

  constructor(props: PropsType) {
    super(props);
    this.state = { };
  }

  public componentDidCatch(error: Error) {
    this.setState({ error });
  }

  public render() {
    return (
      <ErrorBoundaryInner error={this.state.error}>
        {this.props.children}
      </ErrorBoundaryInner>
    );
  }
}

export default ErrorBoundary;
