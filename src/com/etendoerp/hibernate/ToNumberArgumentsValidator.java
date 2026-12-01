package com.etendoerp.hibernate;

import java.time.Duration;
import java.util.List;

import org.hibernate.query.sqm.SqmExpressible;
import org.hibernate.query.sqm.produce.function.ArgumentTypesValidator;
import org.hibernate.query.sqm.produce.function.ArgumentsValidator;
import org.hibernate.query.sqm.produce.function.FunctionArgumentException;
import org.hibernate.query.sqm.produce.function.FunctionParameterType;
import org.hibernate.query.sqm.produce.function.StandardArgumentsValidators;
import org.hibernate.query.sqm.tree.SqmTypedNode;
import org.hibernate.type.spi.TypeConfiguration;

/**
 * Validates `to_number` arguments against the overloads that exist in an Etendo PostgreSQL
 * database:
 * <ul>
 * <li>{@code to_number(text|integer|bigint|numeric|interval)}, defined in
 * src-db/database/model/prescript-PostgreSql.sql for Oracle compatibility</li>
 * <li>{@code to_number(text, text)}, PostgreSQL's own function</li>
 * </ul>
 * Hibernate 6's built-in PostgreSQL `to_number` only accepts character arguments, which rejects
 * valid HQL such as {@code to_number(c_divide(a, b))}. An argument whose type Hibernate cannot
 * infer (for example the result of a database function that is not registered) is accepted and
 * left to the database to resolve, as Hibernate 5 did.
 */
class ToNumberArgumentsValidator implements ArgumentsValidator {

  private static final ArgumentsValidator ARGUMENT_COUNT = StandardArgumentsValidators.between(1,
      2);
  private static final ArgumentsValidator TEXT_WITH_FORMAT = new ArgumentTypesValidator(
      StandardArgumentsValidators.exactly(2), FunctionParameterType.STRING,
      FunctionParameterType.STRING);
  private static final List<ArgumentsValidator> SINGLE_ARGUMENT_OVERLOADS = List.of(
      new ArgumentTypesValidator(StandardArgumentsValidators.exactly(1),
          FunctionParameterType.STRING),
      new ArgumentTypesValidator(StandardArgumentsValidators.exactly(1),
          FunctionParameterType.NUMERIC));

  @Override
  public void validate(List<? extends SqmTypedNode<?>> arguments, String functionName,
      TypeConfiguration typeConfiguration) {
    ARGUMENT_COUNT.validate(arguments, functionName, typeConfiguration);
    if (arguments.size() == 2) {
      TEXT_WITH_FORMAT.validate(arguments, functionName, typeConfiguration);
      return;
    }
    SqmTypedNode<?> argument = arguments.get(0);
    if (isUntyped(argument) || isInterval(argument)) {
      return;
    }
    for (ArgumentsValidator overload : SINGLE_ARGUMENT_OVERLOADS) {
      try {
        overload.validate(arguments, functionName, typeConfiguration);
        return;
      } catch (FunctionArgumentException notThisOverload) {
        // try the next overload
      }
    }
    throw new FunctionArgumentException(String.format(
        "Parameter 1 of function '%s()' must be text, numeric, integer or interval (the overloads"
            + " defined in the database), but argument is of type '%s'",
        functionName, argument.getNodeJavaType().getJavaTypeClass().getName()));
  }

  @Override
  public String getSignature() {
    return "(STRING|NUMERIC|INTERVAL arg[, STRING format])";
  }

  private static boolean isUntyped(SqmTypedNode<?> argument) {
    SqmExpressible<?> type = argument.getNodeType();
    return type == null || argument.getNodeJavaType() == null
        || Object.class.equals(argument.getNodeJavaType().getJavaTypeClass());
  }

  private static boolean isInterval(SqmTypedNode<?> argument) {
    return Duration.class.equals(argument.getNodeJavaType().getJavaTypeClass());
  }
}
